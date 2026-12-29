"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-request";
import type { Person } from "@/features/jobs/api/use-job-board";
import type { ActivityEntity } from "@/features/activity/lib/types";
import { hiringKey } from "@/features/organization/api/hiring-queries";

export type ActivityItem = {
  id: string;
  type: string;
  entityType: ActivityEntity;
  entityId: string;
  payload: unknown;
  createdAt: string;
  actor: Person | null;
  /** Set when a workflow made the change. */
  workflowName: string | null;
  job: { id: string; title: string } | null;
  applicantName: string | null;
};

export function useActivity(orgSlug: string, jobId: string) {
  return useInfiniteQuery({
    queryKey: hiringKey(orgSlug, "activity", jobId),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ job: jobId });
      if (pageParam) params.set("cursor", pageParam);
      return apiRequest<{ items: ActivityItem[]; nextCursor: string | null }>(
        `/api/activity/org/${orgSlug}?${params}`,
        { fallback: "Failed to load activity", signal },
      );
    },
    getNextPageParam: (page) => page.nextCursor,
  });
}
