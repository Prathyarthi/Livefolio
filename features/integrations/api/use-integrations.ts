"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { IntegrationKind } from "@/features/integrations/lib/integrations";
import { hiringKey } from "@/features/organization/api/hiring-queries";
import { apiRequest } from "@/lib/api-request";

export type Integration = {
  id: string;
  kind: IntegrationKind;
  name: string;
  /** Null when every workspace can use it. */
  workspace: { id: string; name: string } | null;
};

const base = (orgSlug: string) => `/api/integrations/org/${orgSlug}`;
const key = (orgSlug: string) => hiringKey(orgSlug, "integrations");

export function useIntegrations(orgSlug: string) {
  return useQuery({
    queryKey: key(orgSlug),
    // It may have been connected in another tab a moment ago.
    refetchOnWindowFocus: "always",
    queryFn: () =>
      apiRequest<{ integrations: Integration[] }>(base(orgSlug), {
        fallback: "Failed to load integrations",
      }),
  });
}

/** Never kept around longer than the dialog that shows it. */
export function useSigningSecret(orgSlug: string, id: string | null) {
  return useQuery({
    queryKey: ["signing-secret", orgSlug, id],
    enabled: id !== null,
    gcTime: 0,
    queryFn: () =>
      apiRequest<{ secret: string }>(`${base(orgSlug)}/id/${id}/secret`, {
        fallback: "Couldn't load the signing secret",
      }),
  });
}

export type IntegrationAction =
  | {
      type: "add";
      input: {
        kind: IntegrationKind;
        name: string;
        address: string;
        workspaceId: string | null;
      };
    }
  | { type: "update"; id: string; input: { name: string; address?: string } }
  | { type: "remove"; id: string }
  | { type: "test"; id: string };

function send(orgSlug: string, action: IntegrationAction) {
  const url = base(orgSlug);
  switch (action.type) {
    case "add":
      return apiRequest<unknown>(url, {
        method: "POST",
        body: action.input,
        fallback: "Couldn't connect it",
      });
    case "update":
      return apiRequest<unknown>(`${url}/id/${action.id}`, {
        method: "PATCH",
        body: action.input,
        fallback: "Couldn't save the changes",
      });
    case "remove":
      return apiRequest<unknown>(`${url}/id/${action.id}`, {
        method: "DELETE",
        fallback: "Couldn't remove it",
      });
    case "test":
      return apiRequest<unknown>(`${url}/id/${action.id}/test`, {
        method: "POST",
        fallback: "Couldn't send the test",
      });
  }
}

export function useIntegrationAction(orgSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: IntegrationAction) => send(orgSlug, action),
    onSettled: (_data, _error, action) =>
      action.type === "test"
        ? undefined
        : queryClient.invalidateQueries({ queryKey: key(orgSlug) }),
  });
}
