import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import type { Person } from "@/features/jobs/api/use-job-board";
import type { JobPriority, JobStatus } from "@/features/jobs/lib/stages";
import { cn } from "@/lib/utils";

const STATUS_DOT: Record<JobStatus, string> = {
  draft: "border-[1.5px] border-text-muted",
  published: "bg-success",
  paused: "bg-warning",
  closed: "bg-text-muted",
};

/** Colour says what the stage means for candidates: open, on hold or not live. */
export function StatusDot({
  status,
  className,
}: {
  status: JobStatus;
  className?: string;
}) {
  return (
    <span
      className={cn("size-2 shrink-0 rounded-full", STATUS_DOT[status], className)}
      aria-hidden
    />
  );
}

export function StageLabel({
  name,
  status,
  className,
}: {
  name: string;
  status: JobStatus;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-1.5 text-[13px] text-text-secondary",
        className,
      )}
    >
      <StatusDot status={status} />
      <span className="truncate">{name}</span>
    </span>
  );
}

export const PRIORITY_LABELS: Record<JobPriority, string> = {
  none: "No priority",
  low: "Low",
  medium: "Medium",
  high: "High",
  urgent: "Urgent",
};

const PRIORITY_BARS: Record<JobPriority, number> = {
  none: 0,
  low: 1,
  medium: 2,
  high: 3,
  urgent: 3,
};

/** Three bars that fill up with priority. All of them turn red when urgent. */
export function PriorityIcon({
  priority,
  className,
}: {
  priority: JobPriority;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 14 14"
      fill="currentColor"
      className={cn(
        "size-3.5 shrink-0",
        priority === "urgent" ? "text-danger" : "text-text-secondary",
        className,
      )}
      aria-hidden
    >
      {[5, 8.5, 12].map((height, index) => (
        <rect
          key={height}
          x={1 + index * 4.5}
          y={13 - height}
          width="3"
          height={height}
          rx="1"
          opacity={index < PRIORITY_BARS[priority] ? 1 : 0.25}
        />
      ))}
    </svg>
  );
}

export function PersonAvatar({
  person,
  className,
}: {
  person: Pick<Person, "name" | "avatar">;
  className?: string;
}) {
  return (
    <Avatar className={cn("size-5", className)}>
      <AvatarImage src={person.avatar ?? undefined} alt="" />
      <AvatarFallback className="bg-surface-sunken text-[10px] dark:bg-white/12 font-medium text-text-secondary">
        {person.name.trim().charAt(0).toUpperCase() || "?"}
      </AvatarFallback>
    </Avatar>
  );
}
