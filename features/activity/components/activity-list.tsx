import Link from "next/link";
import { UserRound, Workflow } from "lucide-react";
import { PersonAvatar } from "@/features/jobs/components/job-bits";
import type { ActivityItem } from "@/features/activity/api/use-activity";
import { describeActivity } from "@/features/activity/lib/describe";
import { formatRelativeTime } from "@/features/notifications/lib/time";
import { jobPath } from "@/features/organization/lib/paths";

function exactTime(iso: string) {
  return new Date(iso).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function ActivityList({
  orgSlug,
  items,
}: {
  orgSlug: string;
  items: ActivityItem[];
}) {
  return (
    <ol className="flex flex-col">
      {items.map((item) => {
        const text = describeActivity(item);
        // The sentence already starts with the candidate's name.
        const byCandidate = item.type === "application.submitted";
        const applicationHref =
          item.entityType === "application" && item.applicantName && item.job
            ? jobPath(orgSlug, item.job.id, "applicants", item.entityId)
            : null;
        return (
          <li key={item.id} className="flex items-start gap-3 py-2 text-sm">
            {item.actor ? (
              <PersonAvatar person={item.actor} className="mt-px" />
            ) : (
              <span className="mt-px flex size-5 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-text-muted">
                {item.workflowName ? (
                  <Workflow className="size-3" aria-hidden />
                ) : (
                  <UserRound className="size-3" aria-hidden />
                )}
              </span>
            )}
            <p className="min-w-0 flex-1 leading-5 break-words text-text-secondary">
              {byCandidate ? null : (
                <span className="font-medium text-text-primary">
                  {item.actor?.name ?? item.workflowName ?? "Someone who left"}{" "}
                </span>
              )}
              {applicationHref ? (
                <Link
                  href={applicationHref}
                  className="underline-offset-4 hover:text-text-primary hover:underline"
                >
                  {text}
                </Link>
              ) : (
                text
              )}
            </p>
            <time
              dateTime={item.createdAt}
              title={exactTime(item.createdAt)}
              className="shrink-0 text-xs leading-5 text-text-muted"
            >
              {formatRelativeTime(item.createdAt)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}
