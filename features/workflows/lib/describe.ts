import { firstStageForStatus, type StageLike } from "@/features/jobs/lib/stages";
import {
  CANDIDATE,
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
  move: "Move the job",
  priority: "Set the priority",
  assign: "Assign someone",
  task: "Create a task",
  notify: "Send a notification",
  email: "Send an email",
  slack: "Post in Slack",
  webhook: "Send to a webhook",
  agent: "Run an agent",
};

export const RUN_STATUS_LABELS: Record<RunStatus, string> = {
  queued: "In progress",
  done: "Finished",
  failed: "Stopped",
  cancelled: "Cancelled",
};

export function describeTrigger(raw: unknown, stages: readonly Named[]): string {
  const trigger = parseDefinition(raw)?.trigger;
  if (!trigger) return "Needs to be set up again";
  if (trigger.type !== "stage") return TRIGGER_LABELS[trigger.type];
  return `A job enters ${nameOf(stages, trigger.stageId, "a deleted stage")}`;
}

export type WorkflowTemplate = {
  id: string;
  name: string;
  description: string;
  definition: WorkflowDefinition;
};

/** Starting points, built from the company's own stages. */
export function workflowTemplates(stages: readonly StageLike[]): WorkflowTemplate[] {
  const closed = firstStageForStatus(stages, "closed");
  const templates: WorkflowTemplate[] = [];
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
  templates.push(
    {
      id: "reply",
      name: "Reply to applicants",
      description: "Everyone who applies gets an email from you right away.",
      definition: {
        trigger: { type: "application" },
        conditions: [],
        steps: [
          {
            type: "email",
            to: CANDIDATE,
            subject: "We received your application",
            message:
              "Thank you for applying. We read every application and will get back to you, whatever we decide.",
          },
        ],
      },
    },
    {
      id: "slack",
      name: "New applicants in Slack",
      description: "Post in a Slack channel when someone applies.",
      definition: {
        trigger: { type: "application" },
        conditions: [],
        steps: [{ type: "slack", integrationId: "", message: "New application" }],
      },
    },
  );
  return templates;
}
