import type { Prisma } from "@/db/generated/prisma/client";
import type { ActivityEntity, ActivityInput } from "@/features/activity/lib/types";

export type ActivityScope = {
  organizationId: string;
  workspaceId: string | null;
  jobId: string | null;
  entityType: ActivityEntity;
  entityId: string;
  /** Null when the change was not made by a person. */
  actorId: string | null;
};

/**
 * Writes events in the caller's transaction, so the log can never disagree with
 * the data, and marks the job as active.
 */
export async function recordActivity(
  tx: Prisma.TransactionClient,
  scope: ActivityScope,
  events: ActivityInput[],
) {
  if (events.length === 0) return;
  const now = Date.now();
  await tx.activityEvent.createMany({
    // A millisecond apart, so events from one change keep their order.
    data: events.map((event, index) => ({
      ...scope,
      ...event,
      createdAt: new Date(now + index),
    })),
  });
  if (scope.jobId) {
    await tx.job.update({
      where: { id: scope.jobId },
      data: { lastActivityAt: new Date() },
      select: { id: true },
    });
  }
}
