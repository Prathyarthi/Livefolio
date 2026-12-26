export const ACTIVITY_TYPES = [
  "job.created",
  "job.updated",
  "job.stage_changed",
  "job.priority_changed",
  "job.assigned",
  "job.deleted",
  "approval.requested",
  "approval.approved",
  "approval.rejected",
  "task.created",
  "task.updated",
  "task.status_changed",
  "task.assigned",
  "task.deleted",
  "application.submitted",
  "application.stage_changed",
  "application.note_added",
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export type ActivityEntity = "job" | "task" | "application";

type StageRef = { name: string | null; status: string };

/**
 * What each event stores. Applicant names are never stored: they are looked up
 * when the log is read, so removing an application removes the name with it.
 */
export type ActivityPayloads = {
  "job.created": { title: string; stage: string | null };
  "job.updated": { fields: string[] };
  "job.stage_changed": { from: StageRef; to: StageRef };
  "job.priority_changed": { from: string; to: string };
  "job.assigned": {
    role: "recruiter" | "hiring_manager";
    from: string | null;
    to: string | null;
  };
  "job.deleted": { title: string };
  "approval.requested": { approver: string };
  "approval.approved": { note: string | null };
  "approval.rejected": { note: string | null };
  "task.created": { title: string };
  "task.updated": { title: string; fields: string[] };
  "task.status_changed": { title: string; from: string; to: string };
  "task.assigned": { title: string; from: string | null; to: string | null };
  "task.deleted": { title: string };
  "application.submitted": Record<string, never>;
  "application.stage_changed": { from: string; to: string };
  "application.note_added": Record<string, never>;
};

export type ActivityInput = {
  [K in ActivityType]: { type: K; payload: ActivityPayloads[K] };
}[ActivityType];

export function isActivityType(value: unknown): value is ActivityType {
  return (
    typeof value === "string" &&
    (ACTIVITY_TYPES as readonly string[]).includes(value)
  );
}
