/**
 * Job stages are the configurable board columns. Each one belongs to a fixed
 * status category, because `Job.status` decides what is public, who can apply
 * and what counts against the hiring plan.
 */
export const JOB_STATUSES = ["draft", "published", "paused", "closed"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/** Statuses that are publicly reachable and count against plan limits. */
export const OPEN_JOB_STATUSES: ReadonlySet<string> = new Set([
  "published",
  "paused",
]);

export const JOB_PRIORITIES = ["none", "low", "medium", "high", "urgent"] as const;
export type JobPriority = (typeof JOB_PRIORITIES)[number];

/** Keep in sync with the seed in 20261226120000_recruitment_ops_core. */
export const DEFAULT_JOB_STAGES: ReadonlyArray<{
  name: string;
  category: JobStatus;
}> = [
  { name: "Draft", category: "draft" },
  { name: "Pending Approval", category: "draft" },
  { name: "Active", category: "published" },
  { name: "On Hold", category: "paused" },
  { name: "Closed", category: "closed" },
];

export type StageLike = {
  id: string;
  name: string;
  category: string;
  sortOrder: number;
};

export function isJobStatus(value: unknown): value is JobStatus {
  return (
    typeof value === "string" &&
    (JOB_STATUSES as readonly string[]).includes(value)
  );
}

/** The stage a job lands in when only its status is known. */
export function firstStageForStatus<T extends StageLike>(
  stages: readonly T[],
  status: string,
): T | null {
  return (
    [...stages]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .find((stage) => stage.category === status) ?? null
  );
}

/**
 * Stages where a job is waiting to go live: every draft stage after the first.
 * With the defaults that is Pending Approval.
 */
export function stagesAwaitingApproval<T extends StageLike>(stages: readonly T[]): T[] {
  return [...stages]
    .filter((stage) => stage.category === "draft")
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .slice(1);
}

export type StageChange<T extends StageLike> =
  | { ok: true; stage: T | null; status: JobStatus }
  | { ok: false; error: string };

/**
 * Works out the next stage and status from a request that may set either one.
 * An explicit stage wins. A status-only change keeps the current stage when it
 * already belongs to that status, so saving a job never moves its card.
 */
export function resolveStageChange<T extends StageLike>(input: {
  stages: readonly T[];
  currentStageId: string | null;
  currentStatus: string;
  requestedStageId?: string;
  requestedStatus?: string;
}): StageChange<T> {
  const { stages, requestedStageId, requestedStatus } = input;

  if (requestedStageId !== undefined) {
    const stage = stages.find((item) => item.id === requestedStageId);
    if (!stage || !isJobStatus(stage.category)) {
      return { ok: false, error: "Stage not found" };
    }
    if (requestedStatus !== undefined && requestedStatus !== stage.category) {
      return { ok: false, error: "That stage does not match the requested status" };
    }
    return { ok: true, stage, status: stage.category };
  }

  const status = requestedStatus ?? input.currentStatus;
  if (!isJobStatus(status)) return { ok: false, error: "Invalid status" };

  const current = stages.find((item) => item.id === input.currentStageId);
  if (current && current.category === status) {
    return { ok: true, stage: current, status };
  }
  return { ok: true, stage: firstStageForStatus(stages, status), status };
}
