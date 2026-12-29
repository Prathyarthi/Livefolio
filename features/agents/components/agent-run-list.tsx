"use client";

import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  useAgentAction,
  type AgentRun,
  type AgentSuggestion,
} from "@/features/agents/api/use-agents";
import {
  JOB_TEXT_LABELS,
  SOURCE_LABELS,
  type AgentRunStatus,
  type Suggestion,
} from "@/features/agents/lib/agent";
import { formatRelativeTime } from "@/features/notifications/lib/time";
import { agentsPath, jobPath } from "@/features/organization/lib/paths";
import { stripRichTextToPlain } from "@/lib/rich-text";
import { cn } from "@/lib/utils";

const STATUS: Record<AgentRunStatus, { label: string; dot: string }> = {
  queued: { label: "Working on it", dot: "bg-brand-secondary" },
  done: { label: "Finished", dot: "bg-success" },
  failed: { label: "Failed", dot: "bg-danger" },
};

/** "Read 1 job and 12 candidates". */
function readLine({ records }: AgentRun): string | null {
  if (records.length === 0) return null;
  const parts = records.map(({ source, ids }) => {
    const plural = source === "workflows" ? "workflow runs" : SOURCE_LABELS[source].label.toLowerCase();
    return `${ids.length} ${ids.length === 1 ? plural.slice(0, -1) : plural}`;
  });
  return `Read ${new Intl.ListFormat("en").format(parts)}`;
}

export function AgentRunList({
  orgSlug,
  runs,
  titleBy,
}: {
  orgSlug: string;
  runs: AgentRun[];
  /** Name each run after what the page doesn't already say. */
  titleBy: "agent" | "target";
}) {
  return (
    <ul className="divide-y divide-border-default">
      {runs.map((run) => (
        <li key={run.id} className="flex flex-col gap-3 py-5 text-sm">
          <div className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-3">
              {titleBy === "agent" ? (
                <Link
                  href={agentsPath(orgSlug, run.agent.id)}
                  className="min-w-0 truncate font-medium text-text-primary underline-offset-4 hover:underline"
                >
                  {run.agent.name}
                </Link>
              ) : run.job ? (
                <Link
                  href={jobPath(orgSlug, run.job.id, "agents")}
                  className="min-w-0 truncate font-medium text-text-primary underline-offset-4 hover:underline"
                >
                  {stripRichTextToPlain(run.job.title)}
                </Link>
              ) : (
                <span className="min-w-0 truncate font-medium text-text-primary">
                  {run.workspace.name}
                </span>
              )}
              <time dateTime={run.createdAt} className="shrink-0 text-xs text-text-muted">
                {formatRelativeTime(run.createdAt)}
              </time>
            </div>
            <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-text-secondary">
              <span
                className={cn("size-2 shrink-0 rounded-full", STATUS[run.status].dot)}
                aria-hidden
              />
              {[
                STATUS[run.status].label,
                run.trigger === "workflow"
                  ? "started by a workflow"
                  : run.startedBy && `started by ${run.startedBy.name}`,
              ]
                .filter(Boolean)
                .join(", ")}
            </p>
          </div>
          {run.error ? <p className="text-text-primary">{run.error}</p> : null}
          {run.result ? (
            <>
              <p className="whitespace-pre-wrap break-words text-text-primary">
                {run.result.summary}
              </p>
              {run.result.findings.length > 0 ? (
                <ul className="flex flex-col gap-2 border-l border-border-default pl-3">
                  {run.result.findings.map((finding, index) => (
                    <li key={index} className="break-words">
                      <span className="font-medium text-text-primary">{finding.title}</span>
                      {finding.detail ? (
                        <span className="block text-text-secondary">{finding.detail}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
              {run.suggestions.map((suggestion) => (
                <SuggestionItem key={suggestion.id} orgSlug={orgSlug} suggestion={suggestion} />
              ))}
              <p className="text-xs text-text-muted">{readLine(run)}</p>
            </>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

const ACCEPT_LABELS: Record<Suggestion["type"], string> = {
  job_text: "Use this text",
  task: "Create task",
  message: "Copy message",
};
const ACCEPTED_LABELS: Record<Suggestion["type"], string> = {
  job_text: "Applied",
  task: "Task created",
  message: "Copied",
};

function SuggestionItem({
  orgSlug,
  suggestion,
}: {
  orgSlug: string;
  suggestion: AgentSuggestion;
}) {
  const action = useAgentAction(orgSlug);
  const { payload, status, decidedBy } = suggestion;

  async function decide(accept: boolean) {
    try {
      if (accept && payload.type === "message") {
        await navigator.clipboard.writeText(
          [payload.subject, payload.body].filter(Boolean).join("\n\n"),
        );
      }
      await action.mutateAsync({ type: "decide", suggestionId: suggestion.id, accept });
      if (accept) toast.success(ACCEPTED_LABELS[payload.type]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't answer this suggestion");
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-border-default p-4">
      <SuggestionBody payload={payload} />
      {payload.reason ? (
        <p className="text-[13px] text-text-secondary">Why: {payload.reason}</p>
      ) : null}
      {status === "pending" ? (
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={action.isPending}
            onClick={() => void decide(true)}
          >
            {ACCEPT_LABELS[payload.type]}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={action.isPending}
            onClick={() => void decide(false)}
          >
            Dismiss
          </Button>
        </div>
      ) : (
        <p className="text-[13px] text-text-muted">
          {status === "accepted" ? ACCEPTED_LABELS[payload.type] : "Dismissed"}
          {decidedBy ? ` by ${decidedBy.name}` : ""}
        </p>
      )}
    </div>
  );
}

const TEXT = "max-h-72 overflow-y-auto whitespace-pre-wrap break-words text-text-primary";

function SuggestionBody({ payload }: { payload: Suggestion }) {
  switch (payload.type) {
    case "job_text":
      return (
        <>
          <p className="font-medium text-text-primary">
            New text for {JOB_TEXT_LABELS[payload.field].toLowerCase()}
          </p>
          <div className={TEXT}>{payload.value}</div>
          {payload.before ? (
            <details className="text-[13px] text-text-secondary">
              <summary className="cursor-pointer">Current text</summary>
              <div className={cn(TEXT, "mt-2 text-text-secondary")}>{payload.before}</div>
            </details>
          ) : null}
        </>
      );
    case "task": {
      const about = [
        payload.assignee === "recruiter"
          ? "For the job's recruiter"
          : payload.assignee === "hiring_manager"
            ? "For the job's hiring manager"
            : null,
        payload.dueDays
          ? `due ${payload.dueDays} ${payload.dueDays === 1 ? "day" : "days"} after you create it`
          : null,
      ].filter(Boolean);
      return (
        <div className="flex flex-col gap-1">
          <p className="font-medium text-text-primary">Task: {payload.title}</p>
          {payload.description ? (
            <p className="whitespace-pre-wrap break-words text-text-secondary">
              {payload.description}
            </p>
          ) : null}
          {about.length > 0 ? (
            <p className="text-[13px] text-text-secondary first-letter:uppercase">
              {about.join(", ")}
            </p>
          ) : null}
        </div>
      );
    }
    case "message":
      return (
        <>
          <p className="font-medium text-text-primary">
            Message to {payload.to}
            {payload.subject ? `: ${payload.subject}` : ""}
          </p>
          <div className={TEXT}>{payload.body}</div>
        </>
      );
  }
}
