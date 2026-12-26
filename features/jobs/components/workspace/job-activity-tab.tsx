"use client";

import { Button } from "@/components/ui/button";
import { useActivity } from "@/features/activity/api/use-activity";
import { ActivityList } from "@/features/activity/components/activity-list";
import { useJobWorkspace } from "@/features/jobs/components/workspace/job-context";
import { ListSkeleton, QueryError } from "@/features/organization/components/workspace-ui";

export function JobActivityTab() {
  const { orgSlug, job } = useJobWorkspace();
  const activity = useActivity(orgSlug, job.id);
  const items = activity.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-4 p-4 pb-12 md:p-8">
      <div className="max-w-3xl">
        {activity.isLoading ? (
          <ListSkeleton rows={6} />
        ) : activity.isError && items.length === 0 ? (
          <QueryError error={activity.error} onRetry={() => void activity.refetch()} />
        ) : items.length === 0 ? (
          <p className="text-sm text-text-secondary">
            Nothing yet. Stage moves, edits, tasks and candidate changes will be listed
            here with who made them.
          </p>
        ) : (
          <>
            <ActivityList orgSlug={orgSlug} items={items} />
            {activity.hasNextPage ? (
              <Button
                variant="ghost"
                size="sm"
                className="mt-2 font-sans"
                disabled={activity.isFetchingNextPage}
                onClick={() => void activity.fetchNextPage()}
              >
                {activity.isFetchingNextPage ? "Loading…" : "Show earlier activity"}
              </Button>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
