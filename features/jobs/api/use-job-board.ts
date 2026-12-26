"use client";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-request";
import {
  jobFilterParams,
  type JobFilters,
  type JobSort,
} from "@/features/jobs/lib/job-filters";
import type { StageCounts } from "@/features/applications/lib/pipeline";
import type { JobPriority, JobStatus, StageInput } from "@/features/jobs/lib/stages";
import { hiringKey, invalidateHiring } from "@/features/organization/api/hiring-queries";

export type Person = { id: string; name: string; avatar: string | null };

export type JobStage = {
  id: string;
  name: string;
  category: JobStatus;
  sortOrder: number;
  jobLimit: number | null;
};

export type JobCard = {
  id: string;
  title: string;
  slug: string;
  status: JobStatus;
  stageId: string | null;
  priority: JobPriority;
  department: string | null;
  location: string | null;
  employmentType: string | null;
  workplaceType: string | null;
  applicationDeadline: string | null;
  publishedAt: string | null;
  createdAt: string;
  lastActivityAt: string;
  workspace: { id: string; name: string };
  customFields?: unknown;
  recruiter: Person | null;
  hiringManager: Person | null;
  /** `tasks` counts the open ones only. */
  _count: { applications: number; tasks: number };
  /** Candidates per stage. Only sent where a list shows it. */
  pipeline?: StageCounts;
};

export type JobColumn = JobStage & { count: number; jobs: JobCard[] };

export type JobSearchResult = {
  jobs: JobCard[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  stages: Array<JobStage & { count: number }>;
};

export type JobChanges = {
  status?: JobStatus;
  stageId?: string;
  /** Card to sit under in the target column; null puts it first. */
  afterId?: string | null;
  priority?: JobPriority;
  recruiterId?: string | null;
  hiringManagerId?: string | null;
};

export function useJobSearch(
  orgSlug: string,
  input: {
    filters: Partial<JobFilters>;
    sort?: JobSort;
    dir?: "asc" | "desc";
    page?: number;
    pageSize?: number;
  },
  options?: { enabled?: boolean },
) {
  const params = jobFilterParams(input.filters);
  if (input.sort) params.set("sort", input.sort);
  if (input.dir) params.set("dir", input.dir);
  if (input.page) params.set("page", String(input.page));
  if (input.pageSize) params.set("pageSize", String(input.pageSize));
  const query = params.toString();
  return useQuery({
    queryKey: hiringKey(orgSlug, "search", query),
    enabled: options?.enabled ?? true,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiRequest<JobSearchResult>(`/api/jobs/org/${orgSlug}/search?${query}`, {
        fallback: "Failed to load jobs",
        signal,
      }),
  });
}

export function useJobBoard(
  orgSlug: string,
  input: { filters: Partial<JobFilters>; perStage: number },
  options?: { enabled?: boolean },
) {
  const params = jobFilterParams(input.filters);
  params.set("perStage", String(input.perStage));
  const query = params.toString();
  return useQuery({
    queryKey: hiringKey(orgSlug, "board", query),
    enabled: options?.enabled ?? true,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiRequest<{ columns: JobColumn[] }>(
        `/api/jobs/org/${orgSlug}/board?${query}`,
        { fallback: "Failed to load the board", signal },
      ),
  });
}

/** Stages and departments that filters and forms choose from. */
export function useJobOptions(orgSlug: string) {
  return useQuery({
    queryKey: hiringKey(orgSlug, "options"),
    queryFn: () =>
      apiRequest<{ stages: JobStage[]; departments: string[] }>(
        `/api/jobs/org/${orgSlug}/options`,
        { fallback: "Failed to load job options" },
      ),
  });
}

/** After anything that may have changed a job or its counts. */
export function refreshJobs(queryClient: ReturnType<typeof useQueryClient>, orgSlug: string) {
  void queryClient.invalidateQueries({ queryKey: ["jobs"] });
  void queryClient.invalidateQueries({ queryKey: ["organizations", orgSlug] });
  return invalidateHiring(queryClient, orgSlug);
}

/** Stage, order, priority and people. Job content is edited with useUpdateJob. */
export function useChangeJob(orgSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: JobChanges }) =>
      apiRequest<unknown>(`/api/jobs/id/${id}`, {
        method: "PATCH",
        body: changes,
        fallback: "Failed to update the job",
      }),
    onSettled: () => refreshJobs(queryClient, orgSlug),
  });
}

export function useBulkChangeJobs(orgSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      jobIds: string[];
      changes: Omit<JobChanges, "afterId">;
    }) =>
      apiRequest<{
        updated: number;
        failed: Array<{ id: string; title: string | null; error: string }>;
      }>(`/api/jobs/org/${orgSlug}/bulk`, {
        method: "POST",
        body: input,
        fallback: "Failed to update the jobs",
      }),
    onSettled: () => refreshJobs(queryClient, orgSlug),
  });
}

export type JobStageSetting = JobStage & { count: number };

/** Every stage of the company, for the people who can change them. */
export function useStageSettings(orgSlug: string) {
  return useQuery({
    queryKey: hiringKey(orgSlug, "stage-settings"),
    queryFn: () =>
      apiRequest<{ stages: JobStageSetting[] }>(`/api/jobs/org/${orgSlug}/stages`, {
        fallback: "Failed to load the stages",
      }),
  });
}

export function useSaveStages(orgSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      stages: StageInput[];
      removed: Array<{ id: string; moveTo?: string | null }>;
    }) =>
      apiRequest<{ stages: JobStageSetting[] }>(`/api/jobs/org/${orgSlug}/stages`, {
        method: "PUT",
        body,
        fallback: "Failed to save the stages",
      }),
    onSuccess: () => refreshJobs(queryClient, orgSlug),
  });
}

export type SavedJobView = { id: string; name: string; query: string };

export function useSavedViews(orgSlug: string) {
  return useQuery({
    queryKey: hiringKey(orgSlug, "views"),
    queryFn: () =>
      apiRequest<{ views: SavedJobView[] }>(`/api/jobs/org/${orgSlug}/views`, {
        fallback: "Failed to load your views",
      }),
  });
}

/** Saves or deletes one of the viewer's own views. */
export function useChangeViews(orgSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: { save: { name: string; query: string } } | { delete: string }) =>
      "save" in change
        ? apiRequest<{ views: SavedJobView[] }>(`/api/jobs/org/${orgSlug}/views`, {
            method: "POST",
            body: change.save,
            fallback: "Failed to save the view",
          })
        : apiRequest<{ views: SavedJobView[] }>(
            `/api/jobs/org/${orgSlug}/views/${change.delete}`,
            { method: "DELETE", fallback: "Failed to delete the view" },
          ),
    onSuccess: (result) => queryClient.setQueryData(hiringKey(orgSlug, "views"), result),
  });
}
