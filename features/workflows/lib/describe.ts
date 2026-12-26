import {
  firstStageForStatus,
  stagesAwaitingApproval,
  type StageLike,
} from "@/features/jobs/lib/stages";
import {
  parseDefinition,
  type RunStatus,
  type WorkflowDefinition,
  type WorkflowStep,
  type WorkflowTrigger,
} from "@/features/workflows/lib/definition";

type Named = { id: string; name: string };
const nameOf = (items: readonly Named[], id: string, missing: string) =>
  items.find((item) => item.id === id)?.name ?? missing;

export const TRIGGER_LABELS: Record<WorkflowTrigger["type"], string> = {
  stage: "A job enters a stage",
  created: "A job is created",
  application: "Someone applies to a job",
  manual: "Someone starts it from the job page",
};

export const STEP_LABELS: Record<WorkflowStep["type"], string> = {
  approval: "Ask for approval",
  move: "Move the job",
  priority: "Set the priority",
  assign: "Assign someone",
  task: "Create a task",
  notify: "Send a notification",
  wait: "Wait",
};

export const RUN_STATUS_LABELS: Record<RunStatus, string> = {
  queued: "In progress",
  approval: "Waiting for approval",
  done: "Finished",
  rejected: "Rejected",
  failed: "Stopped",
  cancelled: "Cancelled",
};

export function describeTrigger(raw: unknown, stages: readonly Named[]): string {
  const trigger = parseDefinition(raw)?.trigger;
  if (!trigger) return "Needs to be set up again";
  if (trigger.type !== "stage") return TRIGGER_LABELS[trigger.type];
  return `A job enters ${nameOf(stages, trigger.stageId, "a deleted stage")}`;
}

/** What happens once an approval is given, for the person deciding. */
export function describeNextStep(
  raw: unknown,
  approvalIndex: number,
  stages: readonly Named[],
): string | null {
  const next = parseDefinition(raw)?.steps[approvalIndex + 1];
  if (!next || next.when) return null;
  if (next.type === "move") {
    return `Approving moves it to ${nameOf(stages, next.stageId, "another stage")}.`;
  }
  return next.type === "approval" ? "Another approval follows." : null;
}

export type WorkflowTemplate = {
  id: string;
  name: string;
  description: string;
  definition: WorkflowDefinition;
};

/** Starting points, built from the company's own stages. */
export function workflowTemplates(stages: readonly StageLike[]): WorkflowTemplate[] {
  const pending = stagesAwaitingApproval(stages)[0];
  const draft = firstStageForStatus(stages, "draft");
  const live = firstStageForStatus(stages, "published");
  const closed = firstStageForStatus(stages, "closed");
  const templates: WorkflowTemplate[] = [];
  if (pending && live) {
    templates.push({
      id: "approval",
      name: "Job approval",
      description: `The hiring manager approves a job in ${pending.name}, then it moves to ${live.name}.`,
      definition: {
        trigger: { type: "stage", stageId: pending.id },
        conditions: [],
        steps: [
          {
            type: "approval",
            approver: "hiring_manager",
            dueDays: null,
            rejectStageId: draft?.id ?? null,
          },
          { type: "move", stageId: live.id },
          { type: "notify", to: "recruiter", message: "Your job was approved and is now live" },
        ],
      },
    });
  }
  templates.push({
    id: "checklist",
    name: "New job checklist",
    description: "Every new job starts with the same tasks for its recruiter and hiring manager.",
    definition: {
      trigger: { type: "created" },
      conditions: [],
      steps: [
        {
          type: "task",
          title: "Review the job description",
          assignee: "hiring_manager",
          dueDays: 2,
        },
        {
          type: "task",
          title: "Agree on the interview panel",
          assignee: "hiring_manager",
          dueDays: 5,
        },
        { type: "task", title: "Add screening questions", assignee: "recruiter", dueDays: 5 },
      ],
    },
  });
  if (closed) {
    templates.push({
      id: "wrap-up",
      name: "Closing a job",
      description: `When a job moves to ${closed.name}, the recruiter gets a task to answer remaining candidates.`,
      definition: {
        trigger: { type: "stage", stageId: closed.id },
        conditions: [],
        steps: [
          {
            type: "task",
            title: "Answer the remaining candidates",
            assignee: "recruiter",
            dueDays: 3,
          },
          { type: "notify", to: "hiring_manager", message: "This job is now closed" },
        ],
      },
    });
  }
  return templates;
}
