"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-request";
import type { Person } from "@/features/jobs/api/use-job-board";
import type { JobPriority } from "@/features/jobs/lib/stages";
import { hiringKey, invalidateHiring } from "@/features/organization/api/hiring-queries";
import type { TaskStatus } from "@/features/tasks/lib/tasks";

export type Task = {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: JobPriority;
  dueDate: string | null;
  completedAt: string | null;
  createdAt: string;
  workspaceId: string;
  createdById: string | null;
  assignee: Person | null;
  job: { id: string; title: string } | null;
  canEdit: boolean;
  canDelete: boolean;
};

export type TaskInput = {
  title: string;
  description?: string | null;
  status?: TaskStatus;
  priority?: JobPriority;
  /** Calendar day, YYYY-MM-DD. */
  dueDate?: string | null;
  assigneeId?: string | null;
};

export function useTasks(
  orgSlug: string,
  filter: {
    jobId?: string;
    workspaceId?: string | null;
    assignee?: string;
    open?: boolean;
  },
) {
  const params = new URLSearchParams();
  if (filter.jobId) params.set("job", filter.jobId);
  if (filter.workspaceId) params.set("workspace", filter.workspaceId);
  if (filter.assignee) params.set("assignee", filter.assignee);
  if (filter.open) params.set("open", "1");
  const query = params.toString();
  return useQuery({
    queryKey: hiringKey(orgSlug, "tasks", query),
    queryFn: ({ signal }) =>
      apiRequest<Task[]>(`/api/tasks/org/${orgSlug}?${query}`, {
        fallback: "Failed to load tasks",
        signal,
      }),
  });
}

export function useCreateTask(orgSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (task: TaskInput & { jobId?: string; workspaceId?: string }) =>
      apiRequest<unknown>(`/api/tasks/org/${orgSlug}`, {
        method: "POST",
        body: task,
        fallback: "Failed to add the task",
      }),
    onSuccess: () => invalidateHiring(queryClient, orgSlug),
  });
}

export function useUpdateTask(orgSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      changes,
    }: {
      id: string;
      changes: Partial<TaskInput> & { afterId?: string | null };
    }) =>
      apiRequest<unknown>(`/api/tasks/id/${id}`, {
        method: "PATCH",
        body: changes,
        fallback: "Failed to update the task",
      }),
    onSettled: () => invalidateHiring(queryClient, orgSlug),
  });
}

export function useDeleteTask(orgSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiRequest<unknown>(`/api/tasks/id/${id}`, {
        method: "DELETE",
        fallback: "Failed to delete the task",
      }),
    onSuccess: () => invalidateHiring(queryClient, orgSlug),
  });
}
