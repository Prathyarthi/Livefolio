import type { Prisma } from "@/db/generated/prisma/client";
import type { ActivityEntity, ActivityInput } from "@/features/activity/lib/types";
import { startWorkflows } from "@/features/workflows/server/start";

/** The workflow run behind a change that no person made directly. */
export type WorkflowSource = { runId: string; name: string; depth: number };

export type ActivityScope = {
  organizationId: string;
  workspaceId: string | null;
  jobId: string | null;
  entityType: ActivityEntity;
  entityId: string;
  /** Null when the change was not made by a person. */
  actorId: string | null;
  workflow?: WorkflowSource;
};

/**
 * Writes events in the caller's transaction, so the log can never disagree with
 * the data, marks the job as active and queues the workflows the events start.
 */
export async function recordActivity(
  tx: Prisma.TransactionClient,
  scope: ActivityScope,
  events: ActivityInput[],
) {
  if (events.length === 0) return;
  const { workflow, ...columns } = scope;
  const now = Date.now();
  await tx.activityEvent.createMany({
    // A millisecond apart, so events from one change keep their order.
    data: events.map((event, index) => ({
      ...columns,
      ...event,
      actorId: workflow ? null : columns.actorId,
      workflowName: workflow?.name ?? null,
      createdAt: new Date(now + index),
    })),
  });
  if (scope.jobId) {
    await tx.job.update({
      where: { id: scope.jobId },
      data: { lastActivityAt: new Date() },
      select: { id: true },
    });
    await startWorkflows(tx, { ...scope, jobId: scope.jobId }, events);
  }
}
