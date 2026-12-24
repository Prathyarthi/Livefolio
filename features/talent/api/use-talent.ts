"use client";

import { useQuery } from "@tanstack/react-query";
import type { SearchFacets } from "@/features/search/lib/facets";
import type { ProofKind } from "@/features/search/lib/proof";
import type { InterpretedSearchQuery, SearchSort } from "@/features/search/lib/query";
import type { NamedVouch } from "@/features/vouches/lib/public";

async function throwApiError(
  response: Response,
  fallbackMessage: string,
): Promise<never> {
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { error?: unknown; message?: unknown; upgradeRequired?: unknown } | null;
  const text = body ? "" : await response.text().catch(() => "");
  const message = [body?.error, body?.message].find(
    (value): value is string =>
      typeof value === "string" && value.trim().length > 0,
  );
  throw Object.assign(new Error(message?.trim() || text.trim() || fallbackMessage), {
    upgradeRequired: body?.upgradeRequired === true,
  });
}

export type TalentPerson = {
  slug: string;
  title: string;
  headline: string;
  location: string | null;
  avatarUrl: string | null;
  skills: string[];
  recentRole: { role: string; company: string } | null;
  yearsExperience: number | null;
  proof: ProofKind[];
  score: number;
  reasons: string[];
  livefolioUrl: string;
  /** Tracked link to the candidate's site when they made it their primary portfolio. */
  portfolioSiteUrl: string | null;
  vouches: NamedVouch[];
};

export type TalentSearchResult = {
  total: number;
  truncated: boolean;
  page: number;
  pageSize: number;
  pageCount: number;
  sort: SearchSort;
  job: { id: string; title: string } | null;
  interpreted: InterpretedSearchQuery;
  facets: SearchFacets;
  people: TalentPerson[];
};

export type TalentSearchOptions = {
  q?: string;
  location?: string;
  skill?: string;
  proof?: ProofKind;
  minExperience?: number;
  maxExperience?: number;
  jobId?: string;
  sort?: SearchSort;
  includeReferences?: boolean;
  page?: number;
  pageSize?: number;
  /** false skips the request (e.g. Free orgs, where talent search is locked). */
  enabled?: boolean;
};

export function useTalentSearch(
  orgSlug: string | undefined,
  workspaceSlug: string | undefined,
  options?: TalentSearchOptions,
) {
  const {
    q,
    location,
    skill,
    proof,
    minExperience,
    maxExperience,
    jobId,
    sort = "relevance",
    includeReferences = false,
    page = 1,
    pageSize = 20,
    enabled = true,
  } = options ?? {};

  return useQuery({
    queryKey: [
      "talent",
      orgSlug,
      workspaceSlug,
      q ?? "",
      location ?? "",
      skill ?? "",
      proof ?? "",
      minExperience ?? "",
      maxExperience ?? "",
      jobId ?? "",
      sort,
      includeReferences ? "references" : "",
      page,
      pageSize,
    ],
    enabled: enabled && Boolean(orgSlug && workspaceSlug),
    retry: (count, error) =>
      !(error as { upgradeRequired?: boolean }).upgradeRequired && count < 3,
    queryFn: async () => {
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (location) params.set("location", location);
      if (skill) params.set("skill", skill);
      if (proof) params.set("proof", proof);
      if (minExperience != null) params.set("minExperience", String(minExperience));
      if (maxExperience != null) params.set("maxExperience", String(maxExperience));
      if (jobId) params.set("jobId", jobId);
      if (includeReferences) params.set("references", "1");
      params.set("sort", sort);
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));
      const qs = params.toString();
      const res = await fetch(
        `/api/talent/org/${orgSlug}/workspace/${workspaceSlug}${qs ? `?${qs}` : ""}`,
        { cache: "no-store" },
      );
      if (!res.ok) await throwApiError(res, "Failed to load talent");
      return res.json() as Promise<TalentSearchResult>;
    },
  });
}
