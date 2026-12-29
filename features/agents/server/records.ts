import type { Prisma } from "@/db/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { stripRichTextToPlain } from "@/lib/rich-text";
import { ServiceError } from "@/lib/service-error";
import type {
  AgentRecords,
  AgentSource,
  JobTextField,
} from "@/features/agents/lib/agent";
import { getJobStages } from "@/features/jobs/server/job-stages";
import { stageTimes } from "@/features/reports/lib/stage-times";

const DAY_MS = 24 * 60 * 60_000;
const MAX_JOBS = 50;
const MAX_CANDIDATES = 40;
const MAX_TASKS = 100;
const MAX_WORKFLOW_RUNS = 30;

/** What a run may read from. Every loader below stays inside it. */
type Scope = {
  organizationId: string;
  workspaceId: string;
  jobId: string | null;
  applicationId: string | null;
};
type Loaded = { ids: string[]; data: unknown };

const daysSince = (date: Date) => Math.floor((Date.now() - date.getTime()) / DAY_MS);

function jobsIn({ organizationId, workspaceId, jobId }: Scope): Prisma.JobWhereInput {
  return {
    organizationId,
    workspaceId,
    ...(jobId ? { id: jobId } : { status: { not: "closed" } }),
  };
}

async function loadJobs(scope: Scope): Promise<Loaded> {
  const [stages, jobs] = await Promise.all([
    getJobStages(scope.organizationId),
    prisma.job.findMany({
      where: jobsIn(scope),
      select: {
        id: true,
        title: true,
        status: true,
        stageId: true,
        priority: true,
        department: true,
        location: true,
        employmentType: true,
        workplaceType: true,
        experienceMin: true,
        experienceMax: true,
        createdAt: true,
        publishedAt: true,
        lastActivityAt: true,
        recruiter: { select: { name: true } },
        hiringManager: { select: { name: true } },
        _count: { select: { applications: true } },
        // The full text only matters when looking at one job.
        ...(scope.jobId
          ? {
              description: true,
              responsibilities: true,
              qualifications: true,
              benefits: true,
              requirements: {
                select: { type: true, category: true, label: true, description: true },
                orderBy: { sortOrder: "asc" as const },
              },
            }
          : {}),
      },
      orderBy: { lastActivityAt: "asc" },
      take: MAX_JOBS,
    }),
  ]);
  const events = await prisma.activityEvent.findMany({
    where: {
      organizationId: scope.organizationId,
      type: { in: ["job.created", "job.stage_changed"] },
      jobId: { in: jobs.map((job) => job.id) },
    },
    select: { jobId: true, type: true, payload: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
  // The same rule as on the reports page, so the two never disagree.
  const now = new Date();
  const { stuck } = stageTimes({
    stages,
    jobs,
    events,
    since: new Date(now.getTime() - 90 * DAY_MS),
    now,
  });
  const stuckDays = new Map(stuck.map((item) => [item.jobId, Math.round(item.days)]));
  return {
    ids: jobs.map((job) => job.id),
    data: jobs.map(
      ({ stageId, createdAt, publishedAt, lastActivityAt, recruiter, hiringManager, _count, ...job }) => ({
        ...job,
        title: stripRichTextToPlain(job.title),
        stage: stages.find((stage) => stage.id === stageId)?.name ?? null,
        recruiter: recruiter?.name ?? null,
        hiringManager: hiringManager?.name ?? null,
        applications: _count.applications,
        daysSinceCreated: daysSince(createdAt),
        daysSincePublished: publishedAt && daysSince(publishedAt),
        daysSinceActivity: daysSince(lastActivityAt),
        stuckInStageForDays: stuckDays.get(job.id) ?? null,
      }),
    ),
  };
}

/** Leaves out email addresses, phone numbers and notes, which no agent needs. */
async function loadCandidates(scope: Scope): Promise<Loaded> {
  const applications = await prisma.application.findMany({
    where: {
      job: jobsIn(scope),
      stage: { notIn: ["hired", "rejected"] },
      ...(scope.applicationId ? { id: scope.applicationId } : {}),
    },
    select: {
      id: true,
      jobId: true,
      stage: true,
      shortlisted: true,
      submittedAt: true,
      updatedAt: true,
      rankScore: true,
      rankReasons: true,
      skillNames: true,
      yearsExperience: true,
      matchedRequirements: true,
      proofKinds: true,
      user: { select: { name: true } },
    },
    // For one job the best matches matter most, across jobs whoever waited longest.
    orderBy: scope.jobId ? [{ rankScoreFine: "desc" }, { id: "asc" }] : { submittedAt: "asc" },
    take: MAX_CANDIDATES,
  });
  return {
    ids: applications.map((item) => item.id),
    data: applications.map(({ user, submittedAt, updatedAt, ...item }) => ({
      ...item,
      name: user.name,
      daysSinceApplied: daysSince(submittedAt),
      daysSinceLastChange: daysSince(updatedAt),
    })),
  };
}

async function loadTasks({ organizationId, workspaceId, jobId }: Scope): Promise<Loaded> {
  const tasks = await prisma.task.findMany({
    where: { organizationId, workspaceId, ...(jobId ? { jobId } : {}), status: { not: "done" } },
    select: {
      id: true,
      jobId: true,
      title: true,
      status: true,
      priority: true,
      dueDate: true,
      assignee: { select: { name: true } },
    },
    orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { id: "asc" }],
    take: MAX_TASKS,
  });
  return {
    ids: tasks.map((task) => task.id),
    data: tasks.map(({ dueDate, assignee, ...task }) => ({
      ...task,
      assignee: assignee?.name ?? null,
      dueDate: dueDate?.toISOString().slice(0, 10) ?? null,
      // Due dates are days, so one is overdue only once its day has passed.
      overdueByDays: dueDate ? Math.max(0, daysSince(dueDate)) : 0,
    })),
  };
}

async function loadWorkflows(scope: Scope): Promise<Loaded> {
  const runs = await prisma.workflowRun.findMany({
    where: { organizationId: scope.organizationId, job: jobsIn(scope) },
    select: {
      id: true,
      jobId: true,
      status: true,
      error: true,
      createdAt: true,
      workflow: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: MAX_WORKFLOW_RUNS,
  });
  return {
    ids: runs.map((run) => run.id),
    data: runs.map(({ workflow, createdAt, ...run }) => ({
      ...run,
      workflow: workflow.name,
      daysAgo: daysSince(createdAt),
    })),
  };
}

/** The only ways an agent can reach data. Add a source here to offer it to agents. */
const LOADERS: Record<AgentSource, (scope: Scope) => Promise<Loaded>> = {
  jobs: loadJobs,
  candidates: loadCandidates,
  tasks: loadTasks,
  workflows: loadWorkflows,
};

/** Loads what the agent may read, and nothing else. */
export async function loadRecords(scope: Scope, sources: readonly AgentSource[]) {
  const loaded = await Promise.all(
    sources.map(async (source) => ({ source, ...(await LOADERS[source](scope)) })),
  );
  const records: AgentRecords = loaded.map(({ source, ids }) => ({ source, ids }));
  return {
    records,
    data: Object.fromEntries(loaded.map(({ source, data }) => [source, data])),
    jobIds: new Set(scope.jobId ? [scope.jobId] : records.find((r) => r.source === "jobs")?.ids),
    jobText: scope.jobId ? await loadJobText(scope.jobId) : null,
  };
}

export async function loadJobText(jobId: string): Promise<Record<JobTextField, string>> {
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    select: { description: true, responsibilities: true, qualifications: true, benefits: true },
  });
  if (!job) throw new ServiceError(404, "The job was deleted");
  return {
    description: job.description,
    responsibilities: job.responsibilities ?? "",
    qualifications: job.qualifications ?? "",
    benefits: job.benefits ?? "",
  };
}
