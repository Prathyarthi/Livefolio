import { after } from "next/server";
import type { Prisma } from "@/db/generated/prisma/client";
import type { ActivityInput } from "@/features/activity/lib/types";
import type { WorkflowSource } from "@/features/activity/server/record";
import { parseJobFieldDefs } from "@/features/jobs/lib/job-fields";
import {
  matchesAll,
  parseDefinition,
  type WorkflowDefinition,
} from "@/features/workflows/lib/definition";

/** One workflow can set off another, but only this many in a row. */
const MAX_DEPTH = 3;

export const CONDITION_SELECT = {
  id: true,
  stageId: true,
  department: true,
  priority: true,
  employmentType: true,
  workplaceType: true,
  recruiterId: true,
  hiringManagerId: true,
  customFields: true,
  workspace: { select: { customJobFields: true } },
} satisfies Prisma.JobSelect;

type ConditionRow = Prisma.JobGetPayload<{ select: typeof CONDITION_SELECT }>;

export function passesConditions(job: ConditionRow, definition: WorkflowDefinition) {
  const fields = parseJobFieldDefs(job.workspace.customJobFields);
  return matchesAll(job, definition.conditions, fields);
}

/**
 * Queues the workflows these events start. It runs in the transaction that made
 * the change, so a change can't be saved without its workflows, or the reverse.
 */
export async function startWorkflows(
  tx: Prisma.TransactionClient,
  scope: {
    organizationId: string;
    workspaceId: string | null;
    jobId: string;
    entityId: string;
    workflow?: WorkflowSource;
  },
  events: readonly ActivityInput[],
) {
  const has = (type: ActivityInput["type"]) => events.some((event) => event.type === type);
  const created = has("job.created");
  const moved = has("job.stage_changed");
  const applied = has("application.submitted");
  if (!created && !moved && !applied) return;

  const job = await tx.job.findUnique({ where: { id: scope.jobId }, select: CONDITION_SELECT });
  if (!job) return;
  if (moved && !scope.workflow) await withdrawApprovals(tx, job);

  const depth = scope.workflow ? scope.workflow.depth + 1 : 0;
  if (depth > MAX_DEPTH) return;
  const workflows = await tx.workflow.findMany({
    where: {
      organizationId: scope.organizationId,
      enabled: true,
      OR: [{ workspaceId: null }, { workspaceId: scope.workspaceId }],
    },
    select: { id: true, definition: true },
  });
  const starts = workflows.filter(({ definition: raw }) => {
    const definition = parseDefinition(raw);
    if (!definition) return false;
    const { trigger } = definition;
    const fires =
      (trigger.type === "created" && created) ||
      (trigger.type === "application" && applied) ||
      (trigger.type === "stage" && (created || moved) && trigger.stageId === job.stageId);
    return fires && passesConditions(job, definition);
  });
  if (starts.length === 0) return;
  await tx.workflowRun.createMany({
    data: starts.map((workflow) => ({
      organizationId: scope.organizationId,
      workflowId: workflow.id,
      jobId: scope.jobId,
      applicationId: applied ? scope.entityId : null,
      definition: workflow.definition as Prisma.InputJsonValue,
      depth,
    })),
    // The same workflow is already busy with this job.
    skipDuplicates: true,
  });
  runWorkflowsSoon();
}

/** Someone took the job out of the stage that asked for approval, so nobody needs to answer. */
async function withdrawApprovals(tx: Prisma.TransactionClient, job: ConditionRow) {
  const runs = await tx.workflowRun.findMany({
    where: { jobId: job.id, status: "approval" },
    select: { id: true, definition: true },
  });
  const ids = runs
    .filter(({ definition }) => {
      const trigger = parseDefinition(definition)?.trigger;
      return trigger?.type === "stage" && trigger.stageId !== job.stageId;
    })
    .map((run) => run.id);
  await cancelRuns(tx, ids, "The job was moved before anyone answered");
}

export async function cancelRuns(tx: Prisma.TransactionClient, ids: string[], reason: string) {
  if (ids.length === 0) return 0;
  const { count } = await tx.workflowRun.updateMany({
    where: { id: { in: ids }, status: { in: ["queued", "approval"] } },
    data: { status: "cancelled", error: reason, runAt: null, lockedUntil: null, finishedAt: new Date() },
  });
  await tx.workflowApproval.updateMany({
    where: { runId: { in: ids }, status: "pending" },
    data: { status: "cancelled" },
  });
  return count;
}

/** Works through the queue once the current response has been sent. */
export function runWorkflowsSoon() {
  try {
    after(async () => {
      const { runDueWorkflows } = await import("@/features/workflows/server/engine");
      await runDueWorkflows();
    });
  } catch {
    // Not inside a request, such as in a script. Opening the job picks it up.
  }
}
