"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { JobStatus } from "@/features/jobs/lib/stages";
import { hiringKey } from "@/features/organization/api/hiring-queries";
import type { ReportPeriod } from "@/features/reports/lib/periods";
import type { StageTime } from "@/features/reports/lib/stage-times";
import { localDay } from "@/features/tasks/lib/tasks";
import { apiRequest } from "@/lib/api-request";

export type Reports = {
  jobs: number;
  stages: Array<StageTime & { name: string; status: JobStatus }>;
  stuckTotal: number;
  stuck: Array<{
    id: string;
    title: string;
    status: JobStatus;
    stage: string;
    workspace: string;
    recruiter: string | null;
    days: number;
  }>;
  overdue: Array<{
    /** Null for tasks nobody was given. */
    person: { id: string; name: string; avatar: string | null } | null;
    total: number;
    tasks: Array<{
      id: string;
      title: string;
      dueDate: string;
      job: { id: string; title: string } | null;
    }>;
  }>;
  workflows: Array<{ id: string; name: string; runs: number; failed: number; canOpen: boolean }>;
};

export function useReports(
  orgSlug: string,
  workspaceId: string | null,
  days: ReportPeriod,
  enabled: boolean,
) {
  const params = new URLSearchParams({ today: localDay(), days: String(days) });
  if (workspaceId) params.set("workspace", workspaceId);
  const query = params.toString();
  return useQuery({
    queryKey: hiringKey(orgSlug, "reports", query),
    enabled,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiRequest<Reports>(`/api/reports/org/${orgSlug}?${query}`, {
        fallback: "Failed to load the reports",
        signal,
      }),
  });
}
