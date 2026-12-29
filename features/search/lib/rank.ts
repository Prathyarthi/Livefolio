import type { ApplicationSnapshotData } from "@/features/applications/lib/types";
import {
  detectRoleFamily,
  emptySearchProfile,
  gatesForRole,
  type JobSearchProfile,
} from "@/features/jobs/lib/search-profile";
import { tokenize } from "@/features/search/lib/match";
import { withLinkedIn } from "@/features/applications/lib/linkedin-snapshot";
import {
  termAsTyped,
  type InterpretedSearchQuery,
} from "@/features/search/lib/query";
import {
  fieldBlobs,
  matchedTerms,
  type FieldBlobs,
} from "@/features/search/lib/rank-fields";
import { displayScore, toFineScore } from "@/features/search/lib/rank-order";
import {
  clamp01,
  fitScore,
  freshnessScore,
  hasPlatformSignal,
  platformScore,
  provenScore,
} from "@/features/search/lib/rank-signals";
import {
  applyReferenceRank,
  referenceMatchTerms,
  type ReferenceForSearch,
} from "@/features/search/lib/references";

export type CandidateRank = {
  /** Displayed integer, always `Math.round(scoreFine)`. */
  score: number;
  /** Unrounded 0-100 score with the reference bonus included. Sort by this. */
  scoreFine: number;
  overlap: number;
  proven: number;
  platform: number;
  fit: number;
  freshness: number;
  reasons: string[];
};

export type RankExtras = {
  name?: string;
  email?: string;
  coverNote?: string | null;
  freshnessAt?: Date | string | null;
  /** Measure freshness at this moment instead of now (applicants: when they applied). */
  freshnessAsOf?: Date | string | null;
  /** Cosine similarity (0-1) between job and candidate embeddings, when available. */
  semanticSimilarity?: number | null;
  /**
   * Per-term cosine similarity (0-1) of job skills/domains against the candidate's
   * skills + tech text. Used when literal/synonym match misses a must-have.
   */
  semanticTermScores?: Record<string, number> | null;
};

/** Bump whenever weights or scoring change so logged results can be compared across versions. */
export const RANKING_VERSION = "field-weighted-v10";

const COMPONENT_WEIGHTS = {
  overlap: 0.45,
  proven: 0.22,
  platform: 0.15,
  fit: 0.1,
  freshness: 0.08,
} as const;

export function searchProfileFromQuery(
  query: InterpretedSearchQuery,
): JobSearchProfile {
  const terms = query.keywords.map((term) => termAsTyped(query.raw, term));
  const { roleFamily, confidence } = detectRoleFamily(
    [query.raw, ...terms].join(" "),
  );
  return emptySearchProfile(`query:${query.raw.slice(0, 48)}`, {
    roleFamily,
    confidence,
    minYears: query.minExperience ?? null,
    location: query.location ?? null,
    mustHaves: query.matchAny ? [] : terms.slice(0, 16),
    niceToHaves: query.matchAny ? terms.slice(0, 16) : [],
    digest: "",
    gates: gatesForRole(roleFamily, confidence),
  });
}

function overlapScore(
  blobs: FieldBlobs,
  profile: JobSearchProfile,
  reasons: string[],
  matchAny: boolean,
  semanticTermScores?: Record<string, number> | null,
  semanticSimilarity?: number | null,
): number {
  const must = matchedTerms(blobs, profile.mustHaves, semanticTermScores);
  const nice = matchedTerms(blobs, profile.niceToHaves, semanticTermScores);
  const domains = matchedTerms(blobs, profile.domains, semanticTermScores);
  const responsibilities = matchedTerms(blobs, profile.responsibilities);
  const digestHits = matchedTerms(blobs, tokenize(profile.digest).slice(0, 12));
  const education = profile.education
    ? matchedTerms(blobs, [profile.education], semanticTermScores)
    : null;

  if (must.hits[0]) {
    const literalMust = must.hits.filter((t) => !must.semanticHits.includes(t));
    if (literalMust[0]) {
      reasons.push(`Must-have: ${literalMust.slice(0, 3).join(", ")}`);
    }
    if (must.semanticHits[0]) {
      reasons.push(`Must-have (close): ${must.semanticHits.slice(0, 2).join(", ")}`);
    }
  } else if (nice.hits[0]) {
    reasons.push(`Matches: ${nice.hits.slice(0, 3).join(", ")}`);
  }
  if (domains.hits[0]) {
    const literalDomains = domains.hits.filter((t) => !domains.semanticHits.includes(t));
    if (literalDomains[0]) {
      reasons.push(`Domain: ${literalDomains.slice(0, 2).join(", ")}`);
    } else if (domains.semanticHits[0]) {
      reasons.push(`Domain: close to ${domains.semanticHits[0]}`);
    }
  }
  if (responsibilities.hits[0]) reasons.push(responsibilities.hits[0]!);

  // An OR query is satisfied by its strongest term; an AND query or JD needs them all.
  let mustScore =
    profile.mustHaves.length > 0
      ? must.score
      : matchAny && nice.hits.length > 0
        ? nice.best
        : digestHits.hits.length > 0
          ? 0.4
          : 0.2;

  // Whole-profile semantic backstop: if must-haves still look empty but the
  // Livefolio is clearly about the same work, don't zero the skill score.
  if (
    profile.mustHaves.length > 0 &&
    must.hits.length === 0 &&
    typeof semanticSimilarity === "number" &&
    semanticSimilarity >= 0.48
  ) {
    mustScore = Math.max(mustScore, clamp01((semanticSimilarity - 0.35) / 0.45) * 0.55);
    reasons.push("Skills: close profile match");
  }

  const core =
    profile.niceToHaves.length === 0
      ? mustScore * 0.9
      : mustScore * 0.7 + (matchAny ? nice.best : nice.score) * 0.2;
  const extra =
    (domains.hits.length > 0 ? 0.1 : 0) +
    (responsibilities.hits.length > 0 ? 0.1 : 0) +
    (education && education.hits.length > 0 ? 0.05 : 0) +
    clamp01(digestHits.hits.length / 8) * 0.1;

  return clamp01(core + extra);
}

function emptyRank(freshness = 0): CandidateRank {
  const scoreFine = toFineScore(freshness * 8);
  return {
    score: displayScore(scoreFine),
    scoreFine,
    overlap: 0,
    proven: 0,
    platform: 0,
    fit: 0,
    freshness,
    reasons: [],
  };
}

/** Job terms that only the LinkedIn import matched, for a "From LinkedIn" reason. */
function linkedInOnlyHits(
  raw: ApplicationSnapshotData | null | undefined,
  merged: FieldBlobs,
  profile: JobSearchProfile,
  extras: RankExtras | undefined,
): string[] {
  if (!raw?.linkedin) return [];
  const terms = [...profile.mustHaves, ...profile.niceToHaves];
  if (terms.length === 0) return [];
  const base = fieldBlobs({ ...raw, linkedin: null }, extras);
  const before = new Set(matchedTerms(base, terms).hits);
  return matchedTerms(merged, terms).hits.filter((term) => !before.has(term));
}

function combineRank(
  raw: ApplicationSnapshotData | null | undefined,
  profile: JobSearchProfile,
  extras: RankExtras | undefined,
  matchAny: boolean,
): CandidateRank {
  // LinkedIn import data (when connected) feeds keyword match, role and years like portfolio data.
  const snapshot = withLinkedIn(raw);
  const blobs = fieldBlobs(snapshot, extras);
  const reasons: string[] = [];
  const overlap = overlapScore(
    blobs,
    profile,
    reasons,
    matchAny,
    extras?.semanticTermScores,
    extras?.semanticSimilarity,
  );
  const fromLinkedIn = linkedInOnlyHits(raw, blobs, profile, extras);
  if (fromLinkedIn[0]) reasons.push(`From LinkedIn: ${fromLinkedIn.slice(0, 2).join(", ")}`);
  // Proof of work stays portfolio-only: LinkedIn text is a claim, not shown work.
  const proven = provenScore(
    raw,
    [...profile.mustHaves, ...profile.niceToHaves],
    profile.gates.liveUrl,
    reasons,
    {
      // Same classification as platform activity: confident engineering roles read code profiles.
      coding: profile.gates.github || profile.gates.leetcode,
      design: profile.roleFamily === "design" && profile.confidence >= 0.6,
    },
  );
  const platform = platformScore(snapshot, profile, reasons);
  const fit = fitScore(snapshot, profile, reasons, extras?.semanticSimilarity);
  const freshness = freshnessScore(extras?.freshnessAt, extras?.freshnessAsOf);

  // Roles without a platform signal (sales, ops, product, design…) must still be able to score 100.
  const platformWeight = hasPlatformSignal(profile) ? COMPONENT_WEIGHTS.platform : 0;
  const total =
    COMPONENT_WEIGHTS.overlap +
    COMPONENT_WEIGHTS.proven +
    platformWeight +
    COMPONENT_WEIGHTS.fit +
    COMPONENT_WEIGHTS.freshness;
  const weighted =
    overlap * COMPONENT_WEIGHTS.overlap +
    proven * COMPONENT_WEIGHTS.proven +
    platform * platformWeight +
    fit * COMPONENT_WEIGHTS.fit +
    freshness * COMPONENT_WEIGHTS.freshness;

  const scoreFine = toFineScore((weighted / total) * 100);
  return {
    score: displayScore(scoreFine),
    scoreFine,
    overlap,
    proven,
    platform,
    fit,
    freshness,
    reasons: [...new Set(reasons)].slice(0, 4),
  };
}

export function rankAgainstJob(
  snapshot: ApplicationSnapshotData | null | undefined,
  profile: JobSearchProfile | null,
  extras?: RankExtras,
): CandidateRank {
  if (!profile) return emptyRank();
  return combineRank(snapshot, profile, extras, false);
}

export function rankAgainstQuery(
  snapshot: ApplicationSnapshotData | null | undefined,
  query: InterpretedSearchQuery,
  extras?: RankExtras,
): CandidateRank {
  if (query.keywords.length === 0 && !query.minExperience) {
    return emptyRank(freshnessScore(extras?.freshnessAt, extras?.freshnessAsOf));
  }
  return combineRank(
    snapshot,
    searchProfileFromQuery(query),
    extras,
    query.matchAny,
  );
}

/**
 * Rank against a job, a recruiter query, or both. With both, the job sets the bar
 * and the query nudges toward what the recruiter is looking for right now.
 */
export function rankCandidate(
  snapshot: ApplicationSnapshotData | null | undefined,
  options: {
    jobProfile?: JobSearchProfile | null;
    query?: InterpretedSearchQuery | null;
    extras?: RankExtras;
    /** Set only when the recruiter has opted in. Adds points; never lowers a score. */
    references?: ReferenceForSearch[];
  },
): CandidateRank {
  const { jobProfile, query, extras } = options;
  const hasQuery = Boolean(query && (query.keywords.length > 0 || query.minExperience));
  let rank: CandidateRank;
  if (jobProfile && query && hasQuery) {
    const job = rankAgainstJob(snapshot, jobProfile, extras);
    const byQuery = rankAgainstQuery(snapshot, query, extras);
    const scoreFine = toFineScore(job.scoreFine * 0.7 + byQuery.scoreFine * 0.3);
    rank = {
      score: displayScore(scoreFine),
      scoreFine,
      overlap: job.overlap * 0.7 + byQuery.overlap * 0.3,
      proven: Math.max(job.proven, byQuery.proven),
      platform: job.platform,
      fit: job.fit,
      freshness: job.freshness,
      reasons: [...new Set([...byQuery.reasons, ...job.reasons])].slice(0, 4),
    };
  } else if (jobProfile) {
    rank = rankAgainstJob(snapshot, jobProfile, extras);
  } else if (query) {
    rank = rankAgainstQuery(snapshot, query, extras);
  } else {
    rank = emptyRank(freshnessScore(extras?.freshnessAt, extras?.freshnessAsOf));
  }

  if (!options.references?.length) return rank;
  const applied = applyReferenceRank(
    rank.scoreFine,
    rank.reasons,
    options.references,
    referenceMatchTerms({
      keywords: query?.keywords,
      mustHaves: jobProfile?.mustHaves,
      niceToHaves: jobProfile?.niceToHaves,
    }),
  );
  return {
    ...rank,
    score: applied.score,
    scoreFine: applied.scoreFine,
    reasons: applied.reasons,
  };
}