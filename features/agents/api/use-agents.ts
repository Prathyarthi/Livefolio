"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AgentRecords,
  AgentResult,
  AgentRunStatus,
  AgentTarget,
  Suggestion,
  SuggestionStatus,
} from "@/features/agents/lib/agent";
import { refreshJobs } from "@/features/jobs/api/use-job-board";
import { hiringKey } from "@/features/organization/api/hiring-queries";
import { apiRequest } from "@/lib/api-request";

export type AgentSummary = {
  id: string;
  name: string;
  description: string | null;
  enabled: boolean;
  target: AgentTarget | null;
  workspace: { id: string; name: string } | null;
  canEdit: boolean;
  runs: number;
  lastRunAt: string | null;
  /** Suggestions nobody has answered. */
  pending: number;
};

export type AgentSuggestion = {
  id: string;
  payload: Suggestion;
  status: SuggestionStatus;
  decidedBy: { name: string } | null;
};

export type AgentRun = {
  id: string;
  trigger: "manual" | "workflow";
  status: AgentRunStatus;
  records: AgentRecords;
  result: AgentResult | null;
  error: string | null;
  createdAt: string;
  agent: { id: string; name: string };
  job: { id: string; title: string } | null;
  workspace: { name: string };
  startedBy: { name: string } | null;
  suggestions: AgentSuggestion[];
};

export type AgentInput = {
  name: string;
  description: string;
  enabled: boolean;
  workspaceId: string | null;
  config: unknown;
};

export type AgentDetail = Omit<AgentInput, "description"> & {
  id: string;
  description: string | null;
  canEdit: boolean;
  runs: AgentRun[];
};

/** An agent someone can run on the job they are looking at. */
export type StartableAgent = { id: string; name: string; description: string | null };

const base = (orgSlug: string) => `/api/agents/org/${orgSlug}`;

const isBusy = (runs: AgentRun[] | undefined) =>
  runs?.some((run) => run.status === "queued") ?? false;

export function useAgents(orgSlug: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: hiringKey(orgSlug, "agents"),
    queryFn: () =>
      apiRequest<{ agents: AgentSummary[]; used: number }>(base(orgSlug), {
        fallback: "Failed to load agents",
      }),
  });
}

export function useAgent(orgSlug: string, id: string | null) {
  return useQuery({
    queryKey: hiringKey(orgSlug, "agents", id),
    enabled: id !== null,
    queryFn: () =>
      apiRequest<AgentDetail>(`${base(orgSlug)}/id/${id}`, {
        fallback: "Failed to load the agent",
      }),
    refetchInterval: (query) => (isBusy(query.state.data?.runs) ? 2000 : false),
  });
}

export function useJobAgents(orgSlug: string, jobId: string) {
  return useQuery({
    queryKey: hiringKey(orgSlug, "job-agents", jobId),
    queryFn: () =>
      apiRequest<{ startable: StartableAgent[]; runs: AgentRun[] }>(
        `${base(orgSlug)}/job/${jobId}`,
        { fallback: "Failed to load agents" },
      ),
    refetchInterval: (query) => (isBusy(query.state.data?.runs) ? 2000 : false),
  });
}

export type AgentAction =
  | { type: "save"; id: string | null; input: AgentInput }
  | { type: "toggle"; id: string; enabled: boolean }
  | { type: "delete"; id: string }
  | { type: "run"; id: string; on: { jobId: string } | { workspaceId: string } }
  | { type: "decide"; suggestionId: string; accept: boolean };

function send(orgSlug: string, action: AgentAction) {
  const url = base(orgSlug);
  switch (action.type) {
    case "save":
      return apiRequest<{ id?: string }>(action.id ? `${url}/id/${action.id}` : url, {
        method: action.id ? "PUT" : "POST",
        body: action.input,
        fallback: "Couldn't save the agent",
      });
    case "toggle":
      return apiRequest<{ id?: string }>(`${url}/id/${action.id}`, {
        method: "PATCH",
        body: { enabled: action.enabled },
        fallback: "Couldn't change the agent",
      });
    case "delete":
      return apiRequest<{ id?: string }>(`${url}/id/${action.id}`, {
        method: "DELETE",
        fallback: "Couldn't delete the agent",
      });
    case "run":
      return apiRequest<{ id?: string }>(`${url}/id/${action.id}/run`, {
        method: "POST",
        body: action.on,
        fallback: "Couldn't start the agent",
      });
    case "decide":
      return apiRequest<{ id?: string }>(`${url}/suggestions/${action.suggestionId}`, {
        method: "POST",
        body: { accept: action.accept },
        fallback: "Couldn't answer this suggestion",
      });
  }
}

/** Every change to agents, their runs and what they suggest. */
export function useAgentAction(orgSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: AgentAction) => send(orgSlug, action),
    // An accepted suggestion can change a job or add a task.
    onSettled: () => refreshJobs(queryClient, orgSlug),
  });
}
