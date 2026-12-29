const DAY_MS = 24 * 60 * 60 * 1000;

/** With fewer stays than this, one odd job would decide what is usual. */
const ENOUGH_STAYS = 3;
/** When a job counts as stuck: twice the usual time, but never sooner than this. */
export const STUCK_AT_LEAST_DAYS = 14;
/** And after this long while there isn't enough history to say what is usual. */
export const STUCK_DEFAULT_DAYS = 30;

type Stage = { id: string; name: string; category: string };

export type StageJob = {
  id: string;
  status: string;
  stageId: string | null;
  createdAt: Date;
  publishedAt: Date | null;
  lastActivityAt: Date;
};

/** A job being created or moved, oldest first. */
export type StageEvent = {
  jobId: string | null;
  type: string;
  payload: unknown;
  createdAt: Date;
};

export type StageTime = {
  stageId: string;
  /** The middle one of all stays that ended in the period. Null without any. */
  usualDays: number | null;
  /** How many stays that is based on. */
  stays: number;
  jobsNow: number;
};

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** The stage an event talks about. Events keep its name, which may have changed since. */
function stageOf(stages: readonly Stage[], ref: { name?: unknown; status?: unknown } | undefined) {
  const named = stages.find((stage) => stage.name === ref?.name);
  if (named) return named;
  const alike = stages.filter((stage) => stage.category === ref?.status);
  return alike.length === 1 ? alike[0] : undefined;
}

/**
 * How long jobs stay in each stage, and which ones are there for much longer
 * than usual. Closed stages are left out, as jobs are meant to stay there.
 */
export function stageTimes({
  stages,
  jobs,
  events,
  since,
  now,
}: {
  stages: readonly Stage[];
  jobs: readonly StageJob[];
  events: readonly StageEvent[];
  since: Date;
  now: Date;
}): { stages: StageTime[]; stuck: Array<{ jobId: string; stageId: string; days: number }> } {
  const days = (from: Date, to: Date) => Math.max(0, (to.getTime() - from.getTime()) / DAY_MS);
  const jobById = new Map(jobs.map((job) => [job.id, job]));
  const lastEvent = new Map<string, Date>();
  const stays = new Map<string, number[]>();

  for (const event of events) {
    const job = event.jobId ? jobById.get(event.jobId) : undefined;
    if (!job) continue;
    if (event.type === "job.stage_changed") {
      const from = (event.payload as { from?: { name?: unknown; status?: unknown } } | null)?.from;
      // Jobs from before moves were recorded: their own dates say when it began.
      const before =
        from?.status === "draft"
          ? job.createdAt
          : from?.status === "published"
            ? job.publishedAt
            : null;
      const entered = lastEvent.get(job.id) ?? before;
      const stage = stageOf(stages, from);
      if (stage && entered && entered <= event.createdAt && event.createdAt >= since) {
        stays.set(stage.id, [...(stays.get(stage.id) ?? []), days(entered, event.createdAt)]);
      }
    }
    lastEvent.set(job.id, event.createdAt);
  }

  const open = stages.filter((stage) => stage.category !== "closed");
  const times = open.map((stage) => {
    const ended = stays.get(stage.id) ?? [];
    return {
      stageId: stage.id,
      usualDays: median(ended),
      stays: ended.length,
      jobsNow: jobs.filter((job) => job.stageId === stage.id).length,
    };
  });

  const limits = new Map(
    times.map(({ stageId, usualDays, stays: count }) => [
      stageId,
      usualDays !== null && count >= ENOUGH_STAYS
        ? Math.max(STUCK_AT_LEAST_DAYS, usualDays * 2)
        : STUCK_DEFAULT_DAYS,
    ]),
  );
  const stuck = jobs.flatMap((job) => {
    const limit = job.stageId ? limits.get(job.stageId) : undefined;
    if (!job.stageId || limit === undefined) return [];
    const began =
      job.status === "published"
        ? job.publishedAt
        : job.status === "draft" && !job.publishedAt
          ? job.createdAt
          : null;
    // Moving a job counts as activity, so it has been there at least since then.
    const entered = lastEvent.get(job.id) ?? began ?? job.lastActivityAt;
    const stayed = days(entered, now);
    return stayed > limit ? [{ jobId: job.id, stageId: job.stageId, days: stayed }] : [];
  });
  stuck.sort((a, b) => b.days - a.days);
  return { stages: times, stuck };
}

/** "Less than a day", "1 day", "12 days". */
export function formatDays(days: number): string {
  const whole = Math.round(days);
  if (days < 1) return "Less than a day";
  return whole === 1 ? "1 day" : `${whole} days`;
}
