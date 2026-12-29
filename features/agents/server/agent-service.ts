import type { Prisma } from "@/db/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ServiceError } from "@/lib/service-error";
import { checkConfig, parseConfig, type Suggestion } from "@/features/agents/lib/agent";
import { loadJobText } from "@/features/agents/server/records";
import { queueAgentRun, runAgentsSoon } from "@/features/agents/server/start";
import { updateJob } from "@/features/jobs/server/job-service";
import {
  canManageJobs,
  canManageOrganization,
  canManageWorkflows,
  canViewReports,
} from "@/features/organization/lib/permissions";
import { assertPlanHasRoom, assertPlanIncludes } from "@/features/organization/server/plan";
import { usersWithWorkspaceAccess } from "@/features/organization/server/people";
import type { CompanyScope } from "@/features/organization/server/scope";
import { createTask } from "@/features/tasks/server/task-service";
import { usesAgent } from "@/features/workflows/lib/definition";

const DAY_MS = 24 * 60 * 60_000;

/** Whoever can manage jobs can run agents. Setting them up takes the same role as workflows. */
function assertCanUse(scope: CompanyScope) {
  if (!canManageJobs(scope.role)) throw new ServiceError(403, "Forbidden");
  assertPlanIncludes(scope.plan, "agents");
}

/** Leads work inside their workspaces. Only owners and admins reach all of them. */
function canEdit(scope: CompanyScope, workspaceId: string | null) {
  return (
    canManageOrganization(scope.role) ||
    (canManageWorkflows(scope.role) &&
      workspaceId !== null &&
      scope.workspaceIds.includes(workspaceId))
  );
}

function visibleTo(scope: CompanyScope): Prisma.AgentWhereInput {
  return {
    organizationId: scope.organizationId,
    OR: [{ workspaceId: null }, { workspaceId: { in: scope.workspaceIds } }],
  };
}

/** A run over a whole workspace says as much as the reports do, so the same people see it. */
function visibleRuns(scope: CompanyScope): Prisma.AgentRunWhereInput {
  return {
    organizationId: scope.organizationId,
    workspaceId: { in: scope.workspaceIds },
    ...(canViewReports(scope.role) ? {} : { jobId: { not: null } }),
  };
}

async function load(scope: CompanyScope, id: string) {
  assertCanUse(scope);
  const agent = await prisma.agent.findFirst({ where: { id, ...visibleTo(scope) } });
  if (!agent) throw new ServiceError(404, "Agent not found");
  return agent;
}

async function loadJob(scope: CompanyScope, id: string) {
  const job = await prisma.job.findFirst({
    where: {
      id,
      organizationId: scope.organizationId,
      workspaceId: { in: scope.workspaceIds },
    },
    select: { id: true, workspaceId: true },
  });
  if (!job) throw new ServiceError(404, "Job not found");
  return job;
}

async function loadEditable(scope: CompanyScope, id: string) {
  const agent = await load(scope, id);
  if (!canEdit(scope, agent.workspaceId)) throw new ServiceError(403, "Forbidden");
  return agent;
}

export async function listAgents(scope: CompanyScope) {
  assertCanUse(scope);
  const agents = await prisma.agent.findMany({
    where: visibleTo(scope),
    select: {
      id: true,
      name: true,
      description: true,
      enabled: true,
      config: true,
      workspace: { select: { id: true, name: true } },
    },
    orderBy: { name: "asc" },
  });
  const ids = agents.map((agent) => agent.id);
  const [runs, pending] = await Promise.all([
    prisma.agentRun.groupBy({
      by: ["agentId"],
      where: { ...visibleRuns(scope), agentId: { in: ids } },
      _count: { _all: true },
      _max: { createdAt: true },
    }),
    prisma.agentSuggestion.groupBy({
      by: ["agentId"],
      where: { agentId: { in: ids }, status: "pending", run: visibleRuns(scope) },
      _count: { _all: true },
    }),
  ]);
  const runsOf = new Map(runs.map((row) => [row.agentId, row]));
  const pendingOf = new Map(pending.map((row) => [row.agentId, row._count._all]));
  const list = agents.map(({ config, ...agent }) => ({
    ...agent,
    target: parseConfig(config)?.target ?? null,
    canEdit: canEdit(scope, agent.workspace?.id ?? null),
    runs: runsOf.get(agent.id)?._count._all ?? 0,
    lastRunAt: runsOf.get(agent.id)?._max.createdAt ?? null,
    pending: pendingOf.get(agent.id) ?? 0,
  }));
  // Counts the ones this person can't see too, as the plan does.
  const used = await prisma.agent.count({ where: { organizationId: scope.organizationId } });
  return { agents: list, used };
}

const RUN_SELECT = {
  id: true,
  trigger: true,
  status: true,
  records: true,
  result: true,
  error: true,
  createdAt: true,
  lockedUntil: true,
  agent: { select: { id: true, name: true } },
  job: { select: { id: true, title: true } },
  workspace: { select: { name: true } },
  startedBy: { select: { name: true } },
  suggestions: {
    select: {
      id: true,
      payload: true,
      status: true,
      decidedBy: { select: { name: true } },
    },
    orderBy: { sortOrder: "asc" },
  },
} satisfies Prisma.AgentRunSelect;

/** The latest runs of one agent, or on one job. */
async function loadRuns(scope: CompanyScope, of: { agentId: string } | { jobId: string }) {
  const runs = await prisma.agentRun.findMany({
    where: { AND: [visibleRuns(scope), of] },
    select: RUN_SELECT,
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  const now = new Date();
  // Covers a retry, or a run whose request was cut short.
  if (runs.some((run) => run.status === "queued" && (!run.lockedUntil || run.lockedUntil < now))) {
    runAgentsSoon();
  }
  return runs;
}

export async function getAgent(scope: CompanyScope, id: string) {
  const { name, description, enabled, workspaceId, config } = await load(scope, id);
  return {
    id,
    name,
    description,
    enabled,
    workspaceId,
    config,
    canEdit: canEdit(scope, workspaceId),
    runs: await loadRuns(scope, { agentId: id }),
  };
}

/** The agents that can run on a job, and what they did there. */
export async function getJobAgents(scope: CompanyScope, jobId: string) {
  assertCanUse(scope);
  const { workspaceId } = await loadJob(scope, jobId);
  const [agents, runs] = await Promise.all([
    prisma.agent.findMany({
      where: {
        organizationId: scope.organizationId,
        enabled: true,
        OR: [{ workspaceId: null }, { workspaceId }],
      },
      select: { id: true, name: true, description: true, config: true },
      orderBy: { name: "asc" },
    }),
    loadRuns(scope, { jobId }),
  ]);
  return {
    startable: agents
      .filter((agent) => parseConfig(agent.config)?.target === "job")
      .map(({ id, name, description }) => ({ id, name, description })),
    runs,
  };
}

export type AgentInput = {
  name: string;
  description: string;
  enabled: boolean;
  workspaceId: string | null;
  config: unknown;
};

/** Creates an agent, or replaces one when `id` is given. */
export async function saveAgent(scope: CompanyScope, input: AgentInput, id?: string) {
  assertCanUse(scope);
  if (id) await loadEditable(scope, id);
  const name = input.name.trim();
  if (!name) throw new ServiceError(400, "Name this agent");
  const { workspaceId, enabled } = input;
  if (workspaceId !== null && !scope.workspaceIds.includes(workspaceId)) {
    throw new ServiceError(404, "Workspace not found");
  }
  if (!canEdit(scope, workspaceId)) {
    throw new ServiceError(403, "Choose a workspace. Only owners and admins can cover all of them.");
  }
  const checked = checkConfig(input.config);
  if (!checked.ok) throw new ServiceError(400, checked.error);

  const { organizationId } = scope;
  const data = {
    name,
    description: input.description.trim() || null,
    enabled,
    workspaceId,
    config: checked.config as Prisma.InputJsonValue,
    ownerId: scope.userId,
  };
  if (id) {
    await prisma.agent.update({ where: { id }, data });
    return id;
  }
  const used = await prisma.agent.count({ where: { organizationId } });
  assertPlanHasRoom(scope.plan, "agent_count", used);
  return (await prisma.agent.create({ data: { ...data, organizationId } })).id;
}

export async function setAgentEnabled(scope: CompanyScope, id: string, enabled: boolean) {
  await loadEditable(scope, id);
  await prisma.agent.update({ where: { id }, data: { enabled } });
}

export async function deleteAgent(scope: CompanyScope, id: string) {
  await loadEditable(scope, id);
  const workflows = await prisma.workflow.findMany({
    where: { organizationId: scope.organizationId },
    select: { name: true, definition: true },
  });
  const [first, ...others] = workflows.filter((item) => usesAgent(item.definition, id));
  if (first) {
    const more = others.length > 0 ? ` and ${others.length} more` : "";
    throw new ServiceError(
      409,
      `${first.name}${more} still runs this agent. Change that workflow first.`,
    );
  }
  await prisma.agent.delete({ where: { id } });
}

/** Runs an agent by hand, on a job or on a workspace. */
export async function startAgent(
  scope: CompanyScope,
  id: string,
  on: { jobId?: string; workspaceId?: string },
) {
  await load(scope, id);
  const { organizationId, workspaceIds, userId } = scope;
  const job = on.jobId ? await loadJob(scope, on.jobId) : null;
  const workspaceId = job?.workspaceId ?? on.workspaceId;
  if (!workspaceId || !workspaceIds.includes(workspaceId)) {
    throw new ServiceError(404, "Workspace not found");
  }
  if (!job && !canViewReports(scope.role)) {
    throw new ServiceError(403, "Only owners, admins and recruitment leads can run this agent");
  }
  await queueAgentRun({
    organizationId,
    agentId: id,
    workspaceId,
    jobId: job?.id ?? null,
    startedById: userId,
  });
}

/** Accepts or dismisses a suggestion. Accepting makes the change as the person who accepts. */
export async function decideSuggestion(scope: CompanyScope, id: string, accept: boolean) {
  assertCanUse(scope);
  const suggestion = await prisma.agentSuggestion.findFirst({
    where: { id, run: visibleRuns(scope) },
    select: { payload: true, run: { select: { workspaceId: true, jobId: true } } },
  });
  if (!suggestion) throw new ServiceError(404, "Suggestion not found");

  // Claimed first, so two people can't both accept it.
  const { count } = await prisma.agentSuggestion.updateMany({
    where: { id, status: "pending" },
    data: {
      status: accept ? "accepted" : "dismissed",
      decidedById: scope.userId,
      decidedAt: new Date(),
    },
  });
  if (count === 0) throw new ServiceError(409, "Someone already answered this suggestion");
  if (!accept) return;
  try {
    await apply(scope, id, suggestion.payload as Suggestion, suggestion.run);
  } catch (error) {
    await prisma.agentSuggestion.update({
      where: { id },
      data: { status: "pending", decidedById: null, decidedAt: null },
    });
    throw error;
  }
}

/** Goes through the same services as a change made by hand, with the same checks. */
async function apply(
  scope: CompanyScope,
  id: string,
  suggestion: Suggestion,
  run: { workspaceId: string; jobId: string | null },
) {
  switch (suggestion.type) {
    case "job_text": {
      if (!run.jobId) throw new ServiceError(400, "This suggestion has no job");
      const current = await loadJobText(run.jobId);
      if (current[suggestion.field] !== suggestion.before) {
        throw new ServiceError(409, "This text was edited after the agent read it. Run it again.");
      }
      await updateJob({
        jobId: run.jobId,
        actorId: scope.userId,
        changes: { [suggestion.field]: suggestion.value },
      });
      return;
    }
    case "task": {
      const jobId = run.jobId ?? suggestion.jobId ?? null;
      const { dueDays } = suggestion;
      await createTask({
        id,
        organization: scope.organization,
        actorId: scope.userId,
        task: {
          ...(jobId ? { jobId } : { workspaceId: run.workspaceId }),
          title: suggestion.title,
          description: suggestion.description,
          assigneeId: await assigneeOf(scope, run.workspaceId, jobId, suggestion.assignee),
          dueDate: dueDays
            ? new Date(Date.now() + dueDays * DAY_MS).toISOString().slice(0, 10)
            : null,
        },
      });
      return;
    }
    case "message":
      // Copied by the person who accepts it. Nothing is sent from here.
      return;
  }
}

/** Null when nobody has that role on the job, or they can't open it. */
async function assigneeOf(
  scope: CompanyScope,
  workspaceId: string,
  jobId: string | null,
  role: "recruiter" | "hiring_manager" | null | undefined,
) {
  if (!jobId || !role) return null;
  const job = await prisma.job.findFirst({
    where: { id: jobId, organizationId: scope.organizationId },
    select: { recruiterId: true, hiringManagerId: true },
  });
  const userId = role === "recruiter" ? job?.recruiterId : job?.hiringManagerId;
  if (!userId) return null;
  const people = await usersWithWorkspaceAccess(scope.organizationId, workspaceId, [userId]);
  return people.has(userId) ? userId : null;
}
