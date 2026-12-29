import { after } from "next/server";
import type { Prisma } from "@/db/generated/prisma/client";
import type { ActivityInput } from "@/features/activity/lib/types";
import { planIncludes } from "@/lib/hiring-plans";
import { ORG_BILLING_SELECT, orgPlanTier } from "@/lib/org-entitlements";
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
  // Workflows made on a paid plan wait here until the company is on one again.
  const company = await tx.organization.findUnique({
    where: { id: scope.organizationId },
    select: ORG_BILLING_SELECT,
  });
  if (!company || !planIncludes(orgPlanTier(company), "workflows")) return;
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
