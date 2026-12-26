"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-request";
import type { JobCard, JobStage } from "@/features/jobs/api/use-job-board";
import type { PipelineStage } from "@/features/jobs/constants/labels";
import { hiringKey } from "@/features/organization/api/hiring-queries";
import { localDay } from "@/features/tasks/lib/tasks";

export type OverviewSetup = {
  profile: boolean;
  workspace: boolean;
  team: boolean;
  job: boolean;
};

export type Overview = {
  permissions: { manageOrganization: boolean; manageJobs: boolean };
  counts: {
    active: number;
    awaitingApproval: number;
    newApplicants: number;
    openTasks: number;
    overdueTasks: number;
    quiet: number;
  };
  awaitingStageIds: string[];
  stages: JobStage[];
  awaitingJobs: JobCard[];
  recentJobs: JobCard[];
  newApplicants: Array<{
    id: string;
    submittedAt: string;
    user: { name: string; avatar: string | null };
    job: { id: string; title: string };
  }>;
  pipeline: Array<{ stage: PipelineStage; count: number }>;
  trend: Array<{ date: string; count: number }>;
  /** Null for people who cannot change company settings. */
  setup: OverviewSetup | null;
};

export function useOverview(orgSlug: string, workspaceId: string | null) {
  const params = new URLSearchParams({ today: localDay() });
  if (workspaceId) params.set("workspace", workspaceId);
  const query = params.toString();
  return useQuery({
    queryKey: hiringKey(orgSlug, "overview", query),
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiRequest<Overview>(`/api/overview/org/${orgSlug}?${query}`, {
        fallback: "Failed to load the overview",
        signal,
      }),
  });
}
