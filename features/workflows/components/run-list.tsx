"use client";

import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatRelativeTime } from "@/features/notifications/lib/time";
import { jobPath } from "@/features/organization/lib/paths";
import { useWorkflowAction, type WorkflowRun } from "@/features/workflows/api/use-workflows";
import { RUN_STATUS_LABELS } from "@/features/workflows/lib/describe";
import { stripRichTextToPlain } from "@/lib/rich-text";
import { cn } from "@/lib/utils";

const DOT: Record<WorkflowRun["status"], string> = {
  queued: "bg-brand-secondary",
  approval: "bg-warning",
  done: "bg-success",
  rejected: "bg-danger",
  failed: "bg-danger",
  cancelled: "bg-text-muted",
};

function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** What the run is waiting for, or why it ended. */
function currentLine(run: WorkflowRun): string | null {
  if (run.status === "approval") {
    const [approval] = run.approvals;
    const due = approval?.dueAt ? `, due ${shortDate(approval.dueAt)}` : "";
    return `Waiting for ${approval?.approver?.name ?? "an owner or admin"}${due}`;
  }
  if (run.status === "queued" && run.runAt && Date.parse(run.runAt) > Date.now()) {
    return `Continues ${shortDate(run.runAt)}`;
  }
  return run.error;
}

export function RunList({
  orgSlug,
  runs,
  titleBy,
  canManage,
}: {
  orgSlug: string;
  runs: WorkflowRun[];
  /** Name each run after what the page doesn't already say. */
  titleBy: "job" | "workflow";
  canManage: boolean;
}) {
  const action = useWorkflowAction(orgSlug);

  function change(type: "stop" | "retry", runId: string) {
    action.mutate({ type, runId }, { onError: (error) => toast.error(error.message) });
  }

  return (
    <ul className="divide-y divide-border-default">
      {runs.map((run) => {
        const line = currentLine(run);
        const active = run.status === "queued" || run.status === "approval";
        return (
          <li key={run.id} className="flex flex-col gap-2 py-4 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              {titleBy === "job" ? (
                <Link
                  href={jobPath(orgSlug, run.job.id, "workflows")}
                  className="min-w-0 truncate font-medium text-text-primary underline-offset-4 hover:underline"
                >
                  {stripRichTextToPlain(run.job.title)}
                </Link>
              ) : (
                <span className="min-w-0 truncate font-medium text-text-primary">
                  {run.workflow.name}
                </span>
              )}
              <time dateTime={run.createdAt} className="shrink-0 text-xs text-text-muted">
                {formatRelativeTime(run.createdAt)}
              </time>
            </div>
            <p className="flex items-center gap-2 text-[13px] text-text-secondary">
              <span className={cn("size-2 shrink-0 rounded-full", DOT[run.status])} aria-hidden />
              {RUN_STATUS_LABELS[run.status]}
            </p>
            {run.log.length > 0 || line ? (
              <ol className="flex flex-col gap-1 border-l border-border-default pl-3 text-[13px] text-text-secondary">
                {run.log.map((entry, index) => (
                  <li key={index}>{entry.text}</li>
                ))}
                {line ? <li className="text-text-primary">{line}</li> : null}
              </ol>
            ) : null}
            {canManage && (active || run.status === "failed") ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="self-start"
                disabled={action.isPending}
                onClick={() => change(active ? "stop" : "retry", run.id)}
              >
                {active ? "Stop" : "Try again"}
              </Button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
