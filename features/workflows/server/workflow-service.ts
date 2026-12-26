import type { Prisma } from "@/db/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/notifications";
import { stripRichTextToPlain } from "@/lib/rich-text";
import { ServiceError } from "@/lib/service-error";
import { recordActivity } from "@/features/activity/server/record";
import { parseJobFieldDefs } from "@/features/jobs/lib/job-fields";
import {
  canManageJobs,
  canManageOrganization,
  canManageWorkflows,
} from "@/features/organization/lib/permissions";
import { jobPath } from "@/features/organization/lib/paths";
import type { CompanyScope } from "@/features/organization/server/scope";
import {
  MAX_WORKFLOWS,
  checkDefinition,
  parseDefinition,
} from "@/features/workflows/lib/definition";
import {
  CONDITION_SELECT,
  cancelRuns,
  passesConditions,
  runWorkflowsSoon,
} from "@/features/workflows/server/start";

const PERSON_SELECT = { id: true, name: true, avatar: true } as const;

const RUN_SELECT = {
  id: true,
  applicationId: true,
  status: true,
  stepIndex: true,
  log: true,
  error: true,
  runAt: true,
  createdAt: true,
  finishedAt: true,
  definition: true,
  workflow: { select: { id: true, name: true } },
  job: { select: { id: true, title: true } },
  approvals: {
    where: { status: "pending" },
    select: { id: true, dueAt: true, createdAt: true, approver: { select: PERSON_SELECT } },
  },
} satisfies Prisma.WorkflowRunSelect;

function assertManager(scope: CompanyScope) {
  if (!canManageWorkflows(scope.role)) throw new ServiceError(403, "Forbidden");
}

/** Leads work inside their workspaces. Only owners and admins reach all of them. */
function canEdit(scope: CompanyScope, workspaceId: string | null) {
  return (
    canManageOrganization(scope.role) ||
    (workspaceId !== null && scope.workspaceIds.includes(workspaceId))
  );
}

function visibleTo(scope: CompanyScope): Prisma.WorkflowWhereInput {
  return {
    organizationId: scope.organizationId,
    OR: [{ workspaceId: null }, { workspaceId: { in: scope.workspaceIds } }],
  };
}

async function loadEditable(scope: CompanyScope, id: string) {
  assertManager(scope);
  const workflow = await prisma.workflow.findFirst({ where: { id, ...visibleTo(scope) } });
  if (!workflow) throw new ServiceError(404, "Workflow not found");
  if (!canEdit(scope, workflow.workspaceId)) throw new ServiceError(403, "Forbidden");
  return workflow;
}

export async function listWorkflows(scope: CompanyScope) {
  assertManager(scope);
  const workflows = await prisma.workflow.findMany({
    where: visibleTo(scope),
    select: {
      id: true,
      name: true,
      enabled: true,
      definition: true,
      workspace: { select: { id: true, name: true } },
    },
    orderBy: { name: "asc" },
  });
  const mine = { workflowId: { in: workflows.map((item) => item.id) } };
  const [totals, failures] = await Promise.all([
    prisma.workflowRun.groupBy({
      by: ["workflowId"],
      where: mine,
      _count: { _all: true },
      _max: { createdAt: true },
    }),
    prisma.workflowRun.groupBy({
      by: ["workflowId"],
      where: { ...mine, status: "failed" },
      _count: { _all: true },
    }),
  ]);
  const total = new Map(totals.map((row) => [row.workflowId, row]));
  const failed = new Map(failures.map((row) => [row.workflowId, row._count._all]));
  return workflows.map((item) => ({
    ...item,
    canEdit: canEdit(scope, item.workspace?.id ?? null),
    runs: total.get(item.id)?._count._all ?? 0,
    failures: failed.get(item.id) ?? 0,
    lastRunAt: total.get(item.id)?._max.createdAt ?? null,
  }));
}

export async function getWorkflow(scope: CompanyScope, id: string) {
  const { name, enabled, workspaceId, definition } = await loadEditable(scope, id);
  const runs = await prisma.workflowRun.findMany({
    where: { workflowId: id },
    select: RUN_SELECT,
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  return { id, name, enabled, workspaceId, definition, runs };
}

export type WorkflowInput = {
  name: string;
  enabled: boolean;
  workspaceId: string | null;
  definition: unknown;
};

/** Creates a workflow, or replaces one when `id` is given. */
export async function saveWorkflow(scope: CompanyScope, input: WorkflowInput, id?: string) {
  assertManager(scope);
  if (id) await loadEditable(scope, id);
  const name = input.name.trim();
  if (!name) throw new ServiceError(400, "Name this workflow");
  const { workspaceId, enabled } = input;
  if (workspaceId !== null && !scope.workspaceIds.includes(workspaceId)) {
    throw new ServiceError(404, "Workspace not found");
  }
  if (!canEdit(scope, workspaceId)) {
    throw new ServiceError(403, "Choose a workspace. Only owners and admins can cover all of them.");
  }

  const { organizationId } = scope;
  const [stages, members, assigned, workspace] = await Promise.all([
    prisma.jobStage.findMany({ where: { organizationId }, select: { id: true } }),
    prisma.organizationMember.findMany({
      where: { organizationId },
      select: { userId: true, role: true },
    }),
    workspaceId
      ? prisma.workspaceMember.findMany({ where: { workspaceId }, select: { userId: true } })
      : null,
    workspaceId
      ? prisma.workspace.findUnique({
          where: { id: workspaceId },
          select: { customJobFields: true },
        })
      : null,
  ]);
  const inWorkspace = assigned && new Set(assigned.map((row) => row.userId));
  const checked = checkDefinition(input.definition, {
    stageIds: new Set(stages.map((stage) => stage.id)),
    personIds: new Set(
      members
        .filter(
          (row) => !inWorkspace || canManageOrganization(row.role) || inWorkspace.has(row.userId),
        )
        .map((row) => row.userId),
    ),
    fields: parseJobFieldDefs(workspace?.customJobFields),
  });
  if (!checked.ok) throw new ServiceError(400, checked.error);

  const data = {
    name,
    enabled,
    workspaceId,
    definition: checked.definition as Prisma.InputJsonValue,
    ownerId: scope.userId,
  };
  if (id) {
    await prisma.workflow.update({ where: { id }, data });
    return id;
  }
  if ((await prisma.workflow.count({ where: { organizationId } })) >= MAX_WORKFLOWS) {
    throw new ServiceError(400, `You can have up to ${MAX_WORKFLOWS} workflows`);
  }
  return (await prisma.workflow.create({ data: { ...data, organizationId } })).id;
}

export async function setWorkflowEnabled(scope: CompanyScope, id: string, enabled: boolean) {
  const { name, workspaceId, definition } = await loadEditable(scope, id);
  // Turning it on checks it again, as a stage or a person may be gone by now.
  if (enabled) await saveWorkflow(scope, { name, workspaceId, definition, enabled }, id);
  else await prisma.workflow.update({ where: { id }, data: { enabled } });
}

export async function deleteWorkflow(scope: CompanyScope, id: string) {
  await loadEditable(scope, id);
  await prisma.workflow.delete({ where: { id } });
}

async function loadJob(scope: CompanyScope, jobId: string) {
  const job = await prisma.job.findFirst({
    where: {
      id: jobId,
      organizationId: scope.organizationId,
      workspaceId: { in: scope.workspaceIds },
    },
    select: { ...CONDITION_SELECT, workspaceId: true },
  });
  if (!job) throw new ServiceError(404, "Job not found");
  return job;
}

/** Runs of one job, and the workflows someone can start on it by hand. */
export async function getJobWorkflows(scope: CompanyScope, jobId: string) {
  const job = await loadJob(scope, jobId);
  const [runs, workflows] = await Promise.all([
    prisma.workflowRun.findMany({
      where: { jobId },
      select: RUN_SELECT,
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    canManageJobs(scope.role)
      ? prisma.workflow.findMany({
          where: {
            organizationId: scope.organizationId,
            enabled: true,
            OR: [{ workspaceId: null }, { workspaceId: job.workspaceId }],
          },
          select: { id: true, name: true, definition: true },
          orderBy: { name: "asc" },
        })
      : [],
  ]);
  const now = new Date();
  // Covers a wait that just ended, or a run whose request was cut short.
  if (runs.some((run) => run.status === "queued" && run.runAt && run.runAt <= now)) {
    runWorkflowsSoon();
  }
  return {
    canManageRuns: canManageWorkflows(scope.role),
    startable: workflows
      .filter((item) => parseDefinition(item.definition)?.trigger.type === "manual")
      .map(({ id, name }) => ({ id, name })),
    runs: runs.map((run) => ({
      ...run,
      approvals: run.approvals.map((approval) => ({
        ...approval,
        canDecide: canDecide(scope, approval.approver?.id ?? null),
      })),
    })),
  };
}

export async function startWorkflow(scope: CompanyScope, jobId: string, workflowId: string) {
  if (!canManageJobs(scope.role)) throw new ServiceError(403, "Forbidden");
  const job = await loadJob(scope, jobId);
  const workflow = await prisma.workflow.findFirst({
    where: {
      id: workflowId,
      organizationId: scope.organizationId,
      enabled: true,
      OR: [{ workspaceId: null }, { workspaceId: job.workspaceId }],
    },
    select: { id: true, name: true, definition: true },
  });
  const definition = parseDefinition(workflow?.definition);
  if (!workflow || definition?.trigger.type !== "manual") {
    throw new ServiceError(404, "Workflow not found");
  }
  if (!passesConditions(job, definition)) {
    throw new ServiceError(409, `This job doesn't match the conditions of ${workflow.name}`);
  }
  const { count } = await prisma.workflowRun.createMany({
    data: [{
      organizationId: scope.organizationId,
      workflowId,
      jobId,
      definition: definition as Prisma.InputJsonValue,
    }],
    skipDuplicates: true,
  });
  if (count === 0) throw new ServiceError(409, `${workflow.name} is already running on this job`);
  runWorkflowsSoon();
}

function canDecide(scope: CompanyScope, approverId: string | null) {
  return approverId === scope.userId || canManageOrganization(scope.role);
}

export async function decideApproval(
  scope: CompanyScope,
  id: string,
  answer: { approve: boolean; note?: string | null },
) {
  const approval = await prisma.workflowApproval.findFirst({
    where: {
      id,
      job: { organizationId: scope.organizationId, workspaceId: { in: scope.workspaceIds } },
    },
    select: {
      runId: true,
      approverId: true,
      job: {
        select: {
          id: true,
          title: true,
          workspaceId: true,
          recruiterId: true,
          createdById: true,
        },
      },
    },
  });
  if (!approval) throw new ServiceError(404, "Approval not found");
  if (!canDecide(scope, approval.approverId)) {
    throw new ServiceError(403, "Only the approver, an owner or an admin can answer this");
  }
  const { job, runId } = approval;
  const note = answer.note?.trim() || null;
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.workflowApproval.updateMany({
      where: { id, status: "pending" },
      data: {
        status: answer.approve ? "approved" : "rejected",
        note,
        decidedById: scope.userId,
        decidedAt: new Date(),
      },
    });
    if (count === 0) throw new ServiceError(409, "This was already answered");
    await tx.workflowRun.updateMany({
      where: { id: runId, status: "approval" },
      data: { status: "queued", runAt: new Date(), lockedUntil: null, attempts: 0 },
    });
    await recordActivity(
      tx,
      {
        organizationId: scope.organizationId,
        workspaceId: job.workspaceId,
        jobId: job.id,
        entityType: "job",
        entityId: job.id,
        actorId: scope.userId,
      },
      [
        answer.approve
          ? { type: "approval.approved", payload: { note } }
          : { type: "approval.rejected", payload: { note } },
      ],
    );
  });
  runWorkflowsSoon();
  const waiting = job.recruiterId ?? job.createdById;
  if (waiting !== scope.userId) {
    void notify({
      userId: waiting,
      type: "workflow.approval",
      title: `${stripRichTextToPlain(job.title)} was ${answer.approve ? "approved" : "rejected"}`,
      body: note,
      href: jobPath(scope.organization.slug, job.id),
    });
  }
}

/** What this person still has to answer, for the overview. */
export function listMyApprovals(scope: CompanyScope) {
  return prisma.workflowApproval.findMany({
    where: {
      status: "pending",
      approverId: scope.userId,
      job: { organizationId: scope.organizationId, workspaceId: { in: scope.workspaceIds } },
    },
    select: {
      id: true,
      createdAt: true,
      dueAt: true,
      job: { select: { id: true, title: true } },
      run: { select: { workflow: { select: { name: true } } } },
    },
    orderBy: { createdAt: "asc" },
    take: 20,
  });
}

async function loadRun(scope: CompanyScope, id: string) {
  assertManager(scope);
  const run = await prisma.workflowRun.findFirst({
    where: {
      id,
      organizationId: scope.organizationId,
      job: { workspaceId: { in: scope.workspaceIds } },
    },
    select: { id: true, status: true },
  });
  if (!run) throw new ServiceError(404, "Run not found");
  return run;
}

export async function stopRun(scope: CompanyScope, id: string) {
  await loadRun(scope, id);
  const stopped = await prisma.$transaction((tx) => cancelRuns(tx, [id], "Stopped by hand"));
  if (stopped === 0) throw new ServiceError(409, "This run has already finished");
}

/** Picks a failed run up at the step that failed. */
export async function retryRun(scope: CompanyScope, id: string) {
  await loadRun(scope, id);
  try {
    const { count } = await prisma.workflowRun.updateMany({
      where: { id, status: "failed" },
      data: { status: "queued", runAt: new Date(), attempts: 0, error: null, finishedAt: null },
    });
    if (count === 0) throw new ServiceError(409, "Only a failed run can be tried again");
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") {
      throw new ServiceError(409, "This workflow is already running on this job again");
    }
    throw error;
  }
  runWorkflowsSoon();
}
