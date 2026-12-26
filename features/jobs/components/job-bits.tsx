import {
  AlertTriangle,
  Minus,
  SignalHigh,
  SignalLow,
  SignalMedium,
  type LucideIcon,
} from "lucide-react";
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
        "inline-flex min-w-0 items-center gap-1.5 text-xs text-text-secondary",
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

const PRIORITY_ICON: Record<JobPriority, LucideIcon> = {
  none: Minus,
  low: SignalLow,
  medium: SignalMedium,
  high: SignalHigh,
  urgent: AlertTriangle,
};

export function PriorityIcon({
  priority,
  className,
}: {
  priority: JobPriority;
  className?: string;
}) {
  const Icon = PRIORITY_ICON[priority];
  return (
    <Icon
      className={cn(
        "size-4 shrink-0",
        priority === "urgent" ? "text-danger" : "text-text-muted",
        className,
      )}
      aria-hidden
    />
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
      <AvatarFallback className="bg-surface-sunken text-[10px] font-medium text-text-secondary">
        {person.name.trim().charAt(0).toUpperCase() || "?"}
      </AvatarFallback>
    </Avatar>
  );
}
