"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  ConnectedPortfolioActionResult,
  OwnerConnectedPortfolio,
  OwnerSiteDetails,
  PortfolioViewersSummary,
} from "@/features/connected-portfolio/lib/types";

const QUERY_KEY = ["connected-portfolio"] as const;
const VIEWERS_KEY = ["connected-portfolio", "viewers"] as const;
const DETAILS_KEY = ["connected-portfolio", "details"] as const;
const DETAILS_POLL_MS = 4000;

async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok) {
    throw new Error(
      (body && typeof body.error === "string" && body.error) || fallback,
    );
  }
  return body as T;
}

export function useConnectedPortfolio(enabled = true) {
  return useQuery({
    queryKey: QUERY_KEY,
    enabled,
    queryFn: async () => {
      const res = await fetch("/api/connected-portfolio", { cache: "no-store" });
      const body = await readJson<{ connectedPortfolio: OwnerConnectedPortfolio | null }>(
        res,
        "Could not load your connected portfolio",
      );
      return body.connectedPortfolio;
    },
  });
}

function useConnectedAction(
  path: string,
  method: "PUT" | "POST",
  fallback: string,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body?: Record<string, unknown>) => {
      const res = await fetch(`/api/connected-portfolio${path}`, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      return readJson<ConnectedPortfolioActionResult>(res, fallback);
    },
    onSuccess: (result) => {
      qc.setQueryData(QUERY_KEY, result.connectedPortfolio);
      void qc.invalidateQueries({ queryKey: VIEWERS_KEY });
      // Connecting creates the Livefolio record for people who did not have one yet.
      if (method === "PUT") void qc.invalidateQueries({ queryKey: ["portfolio"], exact: true });
    },
  });
}

export function useConnectPortfolio() {
  return useConnectedAction("", "PUT", "Could not connect that portfolio");
}

export function useRefreshConnectedPortfolio() {
  return useConnectedAction("/refresh", "POST", "Could not refresh your portfolio");
}

export function useVerifyConnectedPortfolio() {
  return useConnectedAction("/verify", "POST", "Could not check your portfolio");
}

export function useSetPrimaryPortfolio() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (isPrimary: boolean) => {
      const res = await fetch("/api/connected-portfolio", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPrimary }),
      });
      return readJson<{ connectedPortfolio: OwnerConnectedPortfolio }>(
        res,
        "Could not update your primary portfolio",
      );
    },
    onMutate: async (isPrimary) => {
      await qc.cancelQueries({ queryKey: QUERY_KEY });
      const previous = qc.getQueryData<OwnerConnectedPortfolio | null>(QUERY_KEY);
      if (previous) qc.setQueryData(QUERY_KEY, { ...previous, isPrimary });
      return { previous };
    },
    onError: (_error, _isPrimary, context) => {
      if (context?.previous !== undefined) qc.setQueryData(QUERY_KEY, context.previous);
    },
    onSuccess: (result) => {
      qc.setQueryData(QUERY_KEY, result.connectedPortfolio);
    },
  });
}

export function useDisconnectPortfolio() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/connected-portfolio", { method: "DELETE" });
      return readJson<{ success: boolean }>(res, "Could not disconnect your portfolio");
    },
    onSuccess: () => {
      qc.setQueryData(QUERY_KEY, null);
      qc.setQueryData(DETAILS_KEY, null);
      void qc.invalidateQueries({ queryKey: VIEWERS_KEY });
    },
  });
}

/** Details read from the connected site; polls while a read runs in the background. */
export function useSiteDetails(enabled = true) {
  return useQuery({
    queryKey: DETAILS_KEY,
    enabled,
    queryFn: async () => {
      const res = await fetch("/api/connected-portfolio/details", { cache: "no-store" });
      const body = await readJson<{ details: OwnerSiteDetails | null }>(
        res,
        "Could not load your site's details",
      );
      return body.details;
    },
    refetchInterval: (query) =>
      query.state.data?.status === "reading" ? DETAILS_POLL_MS : false,
  });
}

export function useReadSiteDetails() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/connected-portfolio/details/read", { method: "POST" });
      return readJson<{ details: OwnerSiteDetails | null }>(res, "Could not read your site");
    },
    onSuccess: (result) => {
      qc.setQueryData(DETAILS_KEY, result.details);
    },
  });
}

export function usePortfolioViewers(enabled = true) {
  return useQuery({
    queryKey: VIEWERS_KEY,
    enabled,
    queryFn: async () => {
      const res = await fetch("/api/connected-portfolio/viewers", { cache: "no-store" });
      return readJson<PortfolioViewersSummary>(res, "Could not load viewers");
    },
  });
}