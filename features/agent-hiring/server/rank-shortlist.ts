import { prisma } from "@/lib/prisma";
import { canUseTalentSearch } from "@/lib/hiring-plans";
import { orgPlanTier, type OrgBillingProfile } from "@/lib/org-entitlements";
import { getPortfolioPublicUrl } from "@/lib/domain";
import {
  portfolioSiteTrackingUrl,
  siteLeadsSnapshot,
} from "@/features/connected-portfolio/lib/primary";
import {
  applicationSnapshotInclude,
  portfolioToSnapshot,
} from "@/features/applications/lib/snapshot";
import type { ApplicationSnapshotData } from "@/features/applications/lib/types";
import { summarizeSnapshot } from "@/features/applications/lib/applicant-summary";
import { proofKindsOf } from "@/features/search/lib/proof";
import { RANKING_VERSION, rankCandidate } from "@/features/search/lib/rank";
import { compareRankKeys } from "@/features/search/lib/rank-order";
import {
  buildCandidateSkillsText,
  buildJobEmbeddingText,
  computeSemanticTermScoresBatch,
} from "@/features/search/lib/embeddings";
import {
  ensureJobEmbedding,
  ensureOpenToWorkPortfolioEmbeddings,
  querySimilarOpenToWorkPortfolios,
} from "@/features/search/server/vector-store";
import { talentKeywordWhere } from "@/features/talent/lib/search";
import { refreshJobSearchProfile } from "@/features/jobs/lib/extract-search-profile";
import {
  listNamedVouchesByUserIds,
  listReferenceSignalsByUserIds,
} from "@/features/vouches/lib/public";
import {
  SHORTLIST_SIZE,
  mergeShortlist,
  type PoolCandidate,
} from "@/features/agent-hiring/lib/shortlist";

const TALENT_CAP = 300;
const APPLICANT_CAP = 200;

type JobRef = {
  id: string;
  title: string;
  description: string;
};

type RankedPool = {
  candidate: PoolCandidate;
  order: {
    scoreFine: number;
    proof: number;
    skill: number;
    at: Date | null;
    id: string;
  };
};

function enrichFromSnapshot(
  snapshot: ApplicationSnapshotData,
  extras: {
    userId: string;
    name: string;
    headline: string;
    avatarUrl: string | null;
    livefolioUrl: string | null;
    score: number;
    reasons: string[];
    ref: string;
    appliedTo?: string | null;
    appliedJobId?: string | null;
  },
): PoolCandidate {
  const summary = summarizeSnapshot(snapshot);
  const recent = snapshot.experiences[0];
  const slug = snapshot.profile.slug?.trim();
  return {
    ...extras,
    portfolioSiteUrl:
      slug && siteLeadsSnapshot(snapshot.connectedPortfolio)
        ? portfolioSiteTrackingUrl(slug)
        : null,
    location: summary.location,
    yearsExperience: summary.yearsExperience,
    skills: summary.skills,
    recentRole: recent ? { role: recent.role, company: recent.company } : null,
    projectHighlights: summary.projectHighlights,
    proof: proofKindsOf(snapshot),
  };
}

function matchesSourcedBar(candidate: PoolCandidate) {
  return candidate.reasons.some((reason) =>
    /^(Must-have|Matches|Domain|Skills|Reference)/.test(reason),
  );
}

async function rankApplicants(
  job: JobRef,
  jobProfile: Awaited<ReturnType<typeof refreshJobSearchProfile>>,
  includeReferences: boolean,
): Promise<PoolCandidate[]> {
  const rows = await prisma.application.findMany({
    where: { jobId: job.id },
    include: {
      user: { select: { id: true, name: true } },
      snapshot: { select: { data: true } },
    },
    orderBy: [{ submittedAt: "desc" }, { id: "asc" }],
    take: APPLICANT_CAP,
  });
  if (rows.length === 0) return [];

  const signals = includeReferences
    ? await listReferenceSignalsByUserIds(rows.map((row) => row.userId))
    : undefined;

  const ranked: RankedPool[] = rows.map((row) => {
    const snapshot = (row.snapshot?.data as ApplicationSnapshotData | undefined) ?? null;
    const rank = rankCandidate(snapshot, {
      jobProfile,
      extras: {
        name: row.user.name,
        coverNote: row.coverNote,
        freshnessAt: row.profileUpdatedAt,
        freshnessAsOf: row.profileUpdatedAt ? row.submittedAt : null,
      },
      references: signals?.get(row.userId),
    });
    const slug = snapshot?.profile.slug ?? null;
    const candidate = snapshot
      ? enrichFromSnapshot(snapshot, {
          userId: row.userId,
          name: row.user.name,
          headline: snapshot.profile.headline || snapshot.profile.title,
          avatarUrl: snapshot.profile.avatarUrl,
          livefolioUrl: slug ? getPortfolioPublicUrl(slug) : null,
          score: rank.score,
          reasons: rank.reasons,
          ref: row.id,
          appliedTo: job.title,
          appliedJobId: job.id,
        })
      : {
          userId: row.userId,
          name: row.user.name,
          headline: "",
          avatarUrl: null,
          livefolioUrl: null,
          score: rank.score,
          reasons: rank.reasons,
          proof: [],
          ref: row.id,
          appliedTo: job.title,
          appliedJobId: job.id,
        };
    return {
      candidate,
      order: {
        scoreFine: rank.scoreFine,
        proof: rank.proven,
        skill: rank.overlap,
        at: row.submittedAt,
        id: row.id,
      },
    };
  });

  return ranked
    .sort((a, b) => compareRankKeys(a.order, b.order))
    .map(({ candidate }) => candidate);
}

async function rankSourced(
  job: JobRef,
  jobProfile: Awaited<ReturnType<typeof refreshJobSearchProfile>>,
  includeReferences: boolean,
): Promise<PoolCandidate[]> {
  const terms = jobProfile
    ? Array.from(
        new Set([
          ...jobProfile.mustHaves,
          ...jobProfile.niceToHaves,
          ...jobProfile.domains,
        ]),
      )
    : [];
  if (!(terms.length > 0 || job.description.trim().length > 0)) return [];

  const [keywordWhere, jobVector] = await Promise.all([
    terms.length > 0 ? talentKeywordWhere(terms, true) : Promise.resolve(null),
    ensureJobEmbedding(
      job.id,
      buildJobEmbeddingText({
        title: job.title,
        description: job.description,
        searchProfile: jobProfile,
      }),
    ),
    ensureOpenToWorkPortfolioEmbeddings(48),
  ]);

  const vectorSims = jobVector
    ? await querySimilarOpenToWorkPortfolios(jobVector, 60, 0.3)
    : new Map<string, number>();
  const vectorIds = [...vectorSims.keys()];

  const recallClauses = [
    ...(keywordWhere ? [keywordWhere] : []),
    ...(vectorIds.length > 0 ? [{ id: { in: vectorIds } }] : []),
  ];

  const rows =
    recallClauses.length > 0
      ? await prisma.portfolio.findMany({
          where: {
            AND: [
              {
                openToWork: true,
                isPublished: true,
                slug: { not: null },
                resumeReviewStatus: { not: "pending" },
              },
              recallClauses.length === 1 ? recallClauses[0]! : { OR: recallClauses },
            ],
          },
          include: { ...applicationSnapshotInclude, user: { select: { name: true } } },
          orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
          take: TALENT_CAP,
        })
      : [];

  const skillTerms = jobProfile
    ? [
        ...jobProfile.mustHaves,
        ...jobProfile.niceToHaves,
        ...jobProfile.domains,
        ...(jobProfile.education ? [jobProfile.education] : []),
      ]
    : [];
  const termScores =
    skillTerms.length > 0
      ? await computeSemanticTermScoresBatch(
          skillTerms,
          rows.map((row) => ({
            id: row.id,
            skillsText: buildCandidateSkillsText(portfolioToSnapshot(row)),
          })),
        )
      : new Map<string, Record<string, number>>();

  const signals = includeReferences
    ? await listReferenceSignalsByUserIds(rows.map((row) => row.userId))
    : undefined;

  return rows
    .map((row) => {
      const snapshot = portfolioToSnapshot(row);
      const rank = rankCandidate(snapshot, {
        jobProfile,
        extras: {
          name: row.user.name,
          freshnessAt: row.updatedAt,
          semanticSimilarity: vectorSims.get(row.id) ?? null,
          semanticTermScores: termScores?.get(row.id) ?? null,
        },
        references: signals?.get(row.userId),
      });
      const candidate = enrichFromSnapshot(snapshot, {
        userId: row.userId,
        name: row.user.name,
        headline: snapshot.profile.headline || snapshot.profile.title,
        avatarUrl: row.avatarUrl,
        livefolioUrl: getPortfolioPublicUrl(row.slug!),
        score: rank.score,
        reasons: rank.reasons,
        ref: row.slug!,
      });
      const order = {
        scoreFine: rank.scoreFine,
        proof: rank.proven,
        skill: rank.overlap,
        at: row.createdAt,
        id: row.id,
      };
      return { candidate, order };
    })
    .filter(({ candidate }) => matchesSourcedBar(candidate))
    .sort((a, b) => compareRankKeys(a.order, b.order))
    .slice(0, SHORTLIST_SIZE)
    .map(({ candidate }) => candidate);
}

export async function buildAgentShortlist(input: {
  job: JobRef;
  org: OrgBillingProfile;
  includeReferences: boolean;
}) {
  const jobProfile = await refreshJobSearchProfile(input.job.id);
  const talentAllowed = canUseTalentSearch(orgPlanTier(input.org));

  const [applicants, sourced] = await Promise.all([
    rankApplicants(input.job, jobProfile, input.includeReferences),
    talentAllowed
      ? rankSourced(input.job, jobProfile, input.includeReferences)
      : Promise.resolve([] as PoolCandidate[]),
  ]);

  const merged = mergeShortlist(applicants, sourced, SHORTLIST_SIZE);
  const vouches = await listNamedVouchesByUserIds(merged.map((row) => row.userId));
  const candidates = merged.map((row) => ({
    ...row,
    vouches: vouches.get(row.userId) ?? [],
  }));

  return {
    job: { id: input.job.id, title: input.job.title },
    rankingVersion: RANKING_VERSION,
    talentSearch: talentAllowed,
    includeReferences: input.includeReferences,
    pools: { applicants: applicants.length, sourced: sourced.length },
    candidates,
  };
}