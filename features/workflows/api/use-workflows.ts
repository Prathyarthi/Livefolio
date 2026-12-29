"use client";

import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { refreshJobs } from "@/features/jobs/api/use-job-board";
import { hiringKey } from "@/features/organization/api/hiring-queries";
import type { RunLogEntry, RunStatus } from "@/features/workflows/lib/definition";
import { apiRequest } from "@/lib/api-request";

export type WorkflowSummary = {
  id: string;
  name: string;
  enabled: boolean;
  definition: unknown;
  workspace: { id: string; name: string } | null;
  canEdit: boolean;
  runs: number;
  failures: number;
  lastRunAt: string | null;
};

export type WorkflowRun = {
  id: string;
  applicationId: string | null;
  status: RunStatus;
  stepIndex: number;
  log: RunLogEntry[];
  error: string | null;
  runAt: string | null;
  createdAt: string;
  finishedAt: string | null;
  definition: unknown;
  workflow: { id: string; name: string };
  job: { id: string; title: string };
};

export type WorkflowInput = {
  name: string;
  enabled: boolean;
  workspaceId: string | null;
  definition: unknown;
};

export type WorkflowDetail = WorkflowInput & { id: string; runs: WorkflowRun[] };

const base = (orgSlug: string) => `/api/workflows/org/${orgSlug}`;

/** True while the server is still working on something. */
export function isBusy(runs: readonly WorkflowRun[] | undefined) {
  return Boolean(runs?.some((run) => run.status === "queued"));
}

export function useWorkflows(orgSlug: string) {
  return useQuery({
    queryKey: hiringKey(orgSlug, "workflows"),
    queryFn: () =>
      apiRequest<{ workflows: WorkflowSummary[]; used: number }>(base(orgSlug), {
        fallback: "Failed to load workflows",
      }),
  });
}

export function useWorkflow(orgSlug: string, id: string | null) {
  return useQuery({
    queryKey: hiringKey(orgSlug, "workflows", id),
    enabled: id !== null,
    queryFn: () =>
      apiRequest<WorkflowDetail>(`${base(orgSlug)}/id/${id}`, {
        fallback: "Failed to load the workflow",
      }),
  });
}

export function useJobWorkflows(orgSlug: string, jobId: string) {
  return useQuery({
    queryKey: hiringKey(orgSlug, "job-workflows", jobId),
    queryFn: () =>
      apiRequest<{
        runs: WorkflowRun[];
        startable: Array<{ id: string; name: string }>;
        canManageRuns: boolean;
      }>(`${base(orgSlug)}/job/${jobId}`, { fallback: "Failed to load workflows" }),
    refetchInterval: (query) => (isBusy(query.state.data?.runs) ? 1500 : false),
  });
}

/**
 * A workflow changes the job after the request that started it, so load the job
 * again once the workflow has come to rest.
 */
export function useWorkflowRefresh(orgSlug: string, jobId: string) {
  const queryClient = useQueryClient();
  const { data } = useJobWorkflows(orgSlug, jobId);
  const busy = isBusy(data?.runs);
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busy) void refreshJobs(queryClient, orgSlug);
    wasBusy.current = busy;
  }, [busy, queryClient, orgSlug]);
}

export type WorkflowAction =
  | { type: "save"; id: string | null; input: WorkflowInput }
  | { type: "toggle"; id: string; enabled: boolean }
  | { type: "delete"; id: string }
  | { type: "start"; jobId: string; workflowId: string }
  | { type: "stop" | "retry"; runId: string };

function send(orgSlug: string, action: WorkflowAction) {
  const url = base(orgSlug);
  switch (action.type) {
    case "save":
      return apiRequest<{ id?: string }>(action.id ? `${url}/id/${action.id}` : url, {
        method: action.id ? "PUT" : "POST",
        body: action.input,
        fallback: "Couldn't save the workflow",
      });
    case "toggle":
      return apiRequest<{ id?: string }>(`${url}/id/${action.id}`, {
        method: "PATCH",
        body: { enabled: action.enabled },
        fallback: "Couldn't change the workflow",
      });
    case "delete":
      return apiRequest<{ id?: string }>(`${url}/id/${action.id}`, {
        method: "DELETE",
        fallback: "Couldn't delete the workflow",
      });
    case "start":
      return apiRequest<{ id?: string }>(`${url}/job/${action.jobId}`, {
        method: "POST",
        body: { workflowId: action.workflowId },
        fallback: "Couldn't start the workflow",
      });
    default:
      return apiRequest<{ id?: string }>(`${url}/runs/${action.runId}/${action.type}`, {
        method: "POST",
        fallback: "Couldn't change this run",
      });
  }
}

/** Every change to workflows and their runs. */
export function useWorkflowAction(orgSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: WorkflowAction) => send(orgSlug, action),
    onSettled: () => refreshJobs(queryClient, orgSlug),
  });
}
