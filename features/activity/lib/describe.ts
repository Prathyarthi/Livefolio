import { JOB_STATUS_LABELS, PIPELINE_STAGE_LABELS } from "@/features/jobs/constants/labels";
import type { ActivityPayloads, ActivityType } from "@/features/activity/lib/types";
import { TASK_STATUS_LABELS } from "@/features/tasks/lib/tasks";
import { stripRichTextToPlain } from "@/lib/rich-text";

const FIELD_LABELS: Record<string, string> = {
  title: "title",
  description: "description",
  department: "department",
  employmentType: "employment type",
  location: "location",
  workplaceType: "workplace",
  experienceMin: "experience",
  experienceMax: "experience",
  salaryMin: "salary",
  salaryMax: "salary",
  salaryCurrency: "salary",
  responsibilities: "responsibilities",
  qualifications: "qualifications",
  benefits: "benefits",
  customFields: "custom fields",
  screeningQuestions: "screening questions",
  applicationDeadline: "application deadline",
  requirements: "requirements",
  dueDate: "due date",
  priority: "priority",
};

const PRIORITY_WORDS: Record<string, string> = {
  low: "low",
  medium: "medium",
  high: "high",
  urgent: "urgent",
};

function listed(items: string[]) {
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function fieldList(fields: string[]) {
  return listed([...new Set(fields.map((field) => FIELD_LABELS[field] ?? "details"))]);
}

function pipelineStage(stage: string) {
  return (PIPELINE_STAGE_LABELS as Record<string, string>)[stage] ?? stage;
}

function taskStatus(status: string) {
  return (TASK_STATUS_LABELS as Record<string, string>)[status] ?? status;
}

type Entry = { type: string; payload: unknown; applicantName: string | null };

/**
 * What happened, to follow the name of whoever did it: "Ravi" + "added the
 * task…". An application is sent by the candidate, so there it is the whole
 * sentence.
 */
export function describeActivity(entry: Entry): string {
  const payload = entry.payload as never;
  const describe = DESCRIBE[entry.type as ActivityType] as
    | ((payload: never, applicant: string) => string)
    | undefined;
  // Types added later are still worth showing to someone on an older page.
  return describe
    ? describe(payload, entry.applicantName ?? "a candidate who withdrew")
    : "made a change";
}

const DESCRIBE: {
  [K in ActivityType]: (payload: ActivityPayloads[K], applicant: string) => string;
} = {
  "job.created": ({ stage }) => (stage ? `created this job in ${stage}` : "created this job"),
  "job.updated": ({ fields }) => `edited the ${fieldList(fields)}`,
  "job.stage_changed": ({ from, to }) => {
    const name = (ref: typeof from) => ref.name ?? JOB_STATUS_LABELS[ref.status] ?? ref.status;
    const moved = `moved this job from ${name(from)} to ${name(to)}`;
    return to.status === "published" && from.status !== "published"
      ? `${moved}, which made it public`
      : moved;
  },
  "job.priority_changed": ({ to }) =>
    to === "none" ? "removed the priority" : `set the priority to ${PRIORITY_WORDS[to] ?? to}`,
  "job.assigned": ({ role, from, to }) => {
    const label = role === "recruiter" ? "recruiter" : "hiring manager";
    return to ? `made ${to} the ${label}` : `removed ${from ?? "someone"} as ${label}`;
  },
  "job.deleted": ({ title }) => `deleted the job ${stripRichTextToPlain(title)}`,
  "approval.requested": ({ approver }) => `asked ${approver} to approve this job`,
  "approval.approved": ({ note }) => `approved this job${note ? `: “${note}”` : ""}`,
  "approval.rejected": ({ note }) => `rejected this job${note ? `: “${note}”` : ""}`,
  "task.created": ({ title }) => `added the task “${title}”`,
  "task.updated": ({ title, fields }) => `edited the ${fieldList(fields)} of “${title}”`,
  "task.status_changed": ({ title, from, to }) =>
    to === "done"
      ? `finished “${title}”`
      : from === "done"
        ? `reopened “${title}”`
        : `moved “${title}” to ${taskStatus(to)}`,
  "task.assigned": ({ title, to }) =>
    to ? `gave “${title}” to ${to}` : `unassigned “${title}”`,
  "task.deleted": ({ title }) => `deleted the task “${title}”`,
  "application.submitted": (_, applicant) =>
    `${applicant.charAt(0).toUpperCase()}${applicant.slice(1)} applied`,
  "application.stage_changed": ({ from, to }, applicant) =>
    `moved ${applicant} from ${pipelineStage(from)} to ${pipelineStage(to)}`,
  "application.note_added": (_, applicant) => `left a note on ${applicant}`,
};
