import { canManageJobs } from "@/features/organization/lib/permissions";

export const TASK_STATUSES = ["todo", "in_progress", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  done: "Done",
};

/**
 * Anyone in the workspace can add tasks. People who run jobs can change any of
 * them; everyone else only the ones they created or were given.
 */
export function canEditTask(
  role: string,
  userId: string,
  task: { createdById: string | null; assigneeId: string | null },
): boolean {
  return (
    canManageJobs(role) || task.createdById === userId || task.assigneeId === userId
  );
}

/** Whoever was given a task can finish it, but not make it disappear. */
export function canDeleteTask(
  role: string,
  userId: string,
  task: { createdById: string | null },
): boolean {
  return canManageJobs(role) || task.createdById === userId;
}

/** Due dates are calendar days, kept as midnight UTC. */
export function parseDueDate(value: string | null): Date | null {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  // Rejects days that do not exist, which Date would roll into the next month.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
    ? date
    : null;
}

export type DueState = "overdue" | "today" | "upcoming";

/** `today` is the viewer's calendar day as YYYY-MM-DD. */
export function dueState(
  task: { dueDate: string | null; status: string },
  today: string,
): DueState | null {
  if (!task.dueDate || task.status === "done") return null;
  const due = task.dueDate.slice(0, 10);
  return due < today ? "overdue" : due === today ? "today" : "upcoming";
}

/** The viewer's calendar day, not the UTC one. */
export function localDay(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
