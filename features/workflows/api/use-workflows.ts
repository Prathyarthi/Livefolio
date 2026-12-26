"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { refreshJobs, type Person } from "@/features/jobs/api/use-job-board";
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

export type PendingApproval = {
  id: string;
  dueAt: string | null;
  createdAt: string;
  approver: Person | null;
  /** Only sent on a job's own page. */
  canDecide?: boolean;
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
  approvals: PendingApproval[];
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
  return Boolean(
    runs?.some(
      (run) => run.status === "queued" && run.runAt && Date.parse(run.runAt) <= Date.now(),
    ),
  );
}

export function useWorkflows(orgSlug: string) {
  return useQuery({
    queryKey: hiringKey(orgSlug, "workflows"),
    queryFn: () =>
      apiRequest<{ workflows: WorkflowSummary[] }>(base(orgSlug), {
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

export function useMyApprovals(orgSlug: string) {
  return useQuery({
    queryKey: hiringKey(orgSlug, "approvals"),
    queryFn: () =>
      apiRequest<{
        approvals: Array<{
          id: string;
          createdAt: string;
          dueAt: string | null;
          job: { id: string; title: string };
          run: { workflow: { name: string } };
        }>;
      }>(`${base(orgSlug)}/approvals`, { fallback: "Failed to load approvals" }),
  });
}

export type WorkflowAction =
  | { type: "save"; id: string | null; input: WorkflowInput }
  | { type: "toggle"; id: string; enabled: boolean }
  | { type: "delete"; id: string }
  | { type: "start"; jobId: string; workflowId: string }
  | { type: "decide"; id: string; approve: boolean; note?: string }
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
    case "decide":
      return apiRequest<{ id?: string }>(`${url}/approvals/${action.id}`, {
        method: "POST",
        body: { approve: action.approve, note: action.note },
        fallback: "Couldn't send your answer",
      });
    default:
      return apiRequest<{ id?: string }>(`${url}/runs/${action.runId}/${action.type}`, {
        method: "POST",
        fallback: "Couldn't change this run",
      });
  }
}

/** Every change to workflows, their runs and approvals. */
export function useWorkflowAction(orgSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: WorkflowAction) => send(orgSlug, action),
    onSettled: () => refreshJobs(queryClient, orgSlug),
  });
}
