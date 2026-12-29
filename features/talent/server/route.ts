import Elysia, { t } from "elysia";
import type { Prisma } from "@/db/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { canUseTalentSearch } from "@/lib/hiring-plans";
import { ORG_BILLING_SELECT, OrgPlanLimitError, orgPlanTier } from "@/lib/org-entitlements";
import {
  listAccessibleWorkspaces,
  requireOrgMember,
} from "@/features/organization/lib/org-access";
import { getPortfolioPublicUrl } from "@/lib/domain";
import {
  portfolioSiteTrackingUrl,
  siteLeadsSnapshot,
} from "@/features/connected-portfolio/lib/primary";
import { talentKeywordWhere, talentLocationWhere } from "@/features/talent/lib/search";
import { parsePageParams, paginateSlice } from "@/lib/pagination";
import {
  applicationSnapshotInclude,
  portfolioToSnapshot,
} from "@/features/applications/lib/snapshot";
import { summarizeSnapshot } from "@/features/applications/lib/applicant-summary";
import { buildSearchFacets } from "@/features/search/lib/facets";
import { matchesStructuredFilters } from "@/features/search/lib/filters";
import {
  matchesInterpretedQuery,
  snapshotSearchBlob,
} from "@/features/search/lib/match";
import { appendReferenceText } from "@/features/search/lib/references";
import { findUserIdsMatchingReferences } from "@/features/search/server/reference-users";
import { isProofKind, proofKindsOf } from "@/features/search/lib/proof";
import { interpretSearchQuery, parseSearchSort } from "@/features/search/lib/query";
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
import { refreshJobSearchProfile } from "@/features/jobs/lib/extract-search-profile";
import {
  listNamedVouchesByUserIds,
  listReferenceSignalsByUserIds,
} from "@/features/vouches/lib/public";

const QUERY_MAX = 120;
/** Ranking runs in memory, so recall is capped to the most recently updated matches. */
const RECALL_CAP = 300;

function optionalTrim(value?: string | null) {
  if (value == null) return null;
  const trimmed = value.trim().slice(0, QUERY_MAX);
  return trimmed.length > 0 ? trimmed : null;
}

function optionalNumber(value?: string | null): number | undefined {
  if (value == null || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function clauseOrUsers(
  clause: Prisma.PortfolioWhereInput | null,
  userIds: string[],
): Prisma.PortfolioWhereInput | null {
  if (userIds.length === 0) return clause;
  if (!clause) return { userId: { in: userIds } };
  return { OR: [clause, { userId: { in: userIds } }] };
}

export const talent = new Elysia({ prefix: "/talent" }).get(
  "/org/:orgSlug",
  async (ctx) => {
    const session = await getSession(ctx.request);
    if (!session) {
      ctx.set.status = 401;
      return { error: "Unauthorized" };
    }

    const org = await prisma.organization.findUnique({
      where: { slug: ctx.params.orgSlug },
      select: ORG_BILLING_SELECT,
    });
    if (!org) {
      ctx.set.status = 404;
      return { error: "Organization not found" };
    }

    const membership = await requireOrgMember(org.id, session.userId);
    const workspaces = membership
      ? await listAccessibleWorkspaces(org.id, session.userId, membership.role)
      : [];
    if (workspaces.length === 0) {
      ctx.set.status = 403;
      return { error: "Forbidden" };
    }

    // Talent search is Pro and above; Free orgs get a 403 with an upgrade prompt.
    if (!canUseTalentSearch(orgPlanTier(org))) {
      ctx.set.status = 403;
      return new OrgPlanLimitError("talent", org.slug).toBody();
    }

    const q = optionalTrim(ctx.query.q);
    const includeReferences =
      ctx.query.references === "1" || ctx.query.references === "true";
    const location = optionalTrim(ctx.query.location);
    const skill = optionalTrim(ctx.query.skill);
    const proof = isProofKind(ctx.query.proof) ? ctx.query.proof : undefined;
    const minExperience = optionalNumber(ctx.query.minExperience);
    const maxExperience = optionalNumber(ctx.query.maxExperience);
    const sort = parseSearchSort(ctx.query.sort);
    const { page: requestedPage, pageSize } = parsePageParams(ctx.query);

    const jobId = optionalTrim(ctx.query.jobId);
    let job: { id: string; title: string } | null = null;
    if (jobId) {
      job = await prisma.job.findFirst({
        where: {
          id: jobId,
          organizationId: org.id,
          workspaceId: { in: workspaces.map((ws) => ws.id) },
        },
        select: { id: true, title: true },
      });
      if (!job) {
        ctx.set.status = 404;
        return { error: "Job not found" };
      }
    }
    const jobProfile = job ? await refreshJobSearchProfile(job.id) : null;

    const interpreted = interpretSearchQuery(q ?? undefined);
    const jobTerms = jobProfile
      ? [...jobProfile.mustHaves, ...jobProfile.niceToHaves]
      : [];
    const recallTerms =
      interpreted.keywords.length > 0 ? interpreted.keywords : jobTerms;
    const referenceQuery =
      interpreted.keywords.length > 0
        ? interpreted
        : {
            ...interpreted,
            keywords: recallTerms.slice(0, 8),
            matchAny: true,
          };
    const [keywordWhere, skillWhere, keywordReferenceIds, skillReferenceIds] =
      await Promise.all([
        talentKeywordWhere(
          recallTerms,
          interpreted.keywords.length > 0 ? interpreted.matchAny : true,
        ),
        skill ? talentKeywordWhere([skill], false) : Promise.resolve(null),
        includeReferences
          ? findUserIdsMatchingReferences({ interpreted: referenceQuery })
          : Promise.resolve([] as string[]),
        includeReferences && skill
          ? findUserIdsMatchingReferences({
              interpreted: { ...interpreted, keywords: [], matchAny: false },
              skill,
            })
          : Promise.resolve([] as string[]),
      ]);
    const resolvedLocation = location ?? interpreted.location ?? null;

    const filters: Prisma.PortfolioWhereInput[] = [
      {
        openToWork: true,
        isPublished: true,
        slug: { not: null },
        resumeReviewStatus: { not: "pending" },
      },
    ];
    if (resolvedLocation) filters.push(talentLocationWhere(resolvedLocation));
    const keywordClause = clauseOrUsers(keywordWhere, keywordReferenceIds);
    const skillClause = clauseOrUsers(skillWhere, skillReferenceIds);
    if (skillClause) filters.push(skillClause);

    let vectorSims = new Map<string, number>();
    let vectorIds: string[] = [];
    if (job && jobProfile) {
      await ensureOpenToWorkPortfolioEmbeddings(48);
      const jobVector = await ensureJobEmbedding(
        job.id,
        buildJobEmbeddingText({
          title: job.title,
          searchProfile: jobProfile,
        }),
      );
      if (jobVector) {
        vectorSims = await querySimilarOpenToWorkPortfolios(jobVector, 80, 0.28);
        vectorIds = [...vectorSims.keys()];
      }
    }

    if (keywordClause && vectorIds.length > 0) {
      filters.push({ OR: [keywordClause, { id: { in: vectorIds } }] });
    } else if (keywordClause) {
      filters.push(keywordClause);
    } else if (vectorIds.length > 0) {
      filters.push({ id: { in: vectorIds } });
    }

    const rows = await prisma.portfolio.findMany({
      where: { AND: filters },
      include: applicationSnapshotInclude,
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: RECALL_CAP,
    });

    const signals = includeReferences
      ? await listReferenceSignalsByUserIds(rows.map((row) => row.userId))
      : undefined;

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

    const matched = rows
      .map((row) => {
        const snapshot = portfolioToSnapshot(row);
        return { row, snapshot, references: signals?.get(row.userId) };
      })
      .filter(({ row, snapshot, references }) => {
        const blob = appendReferenceText(snapshotSearchBlob(snapshot), references);
        if (!matchesInterpretedQuery(blob, interpreted)) return false;
        return matchesStructuredFilters(
          snapshot,
          {
            location: resolvedLocation ?? undefined,
            skill: skill ?? undefined,
            proof,
            minExperience: minExperience ?? interpreted.minExperience,
            maxExperience,
          },
          row.updatedAt,
          {
            skillText: references?.map((ref) => ref.story).join(" "),
          },
        );
      })
      .map(({ row, snapshot, references }) => ({
        row,
        snapshot,
        rank: rankCandidate(snapshot, {
          jobProfile,
          query: interpreted,
          extras: {
            freshnessAt: row.updatedAt,
            semanticSimilarity: vectorSims.get(row.id) ?? null,
            semanticTermScores: termScores?.get(row.id) ?? null,
          },
          references,
        }),
      }))
      .sort((a, b) => {
        if (sort === "relevance") {
          // Nobody applied here, so the applied-time step is when the profile was created:
          // earliest first, and unlike updatedAt it does not move when someone edits.
          return compareRankKeys(
            {
              scoreFine: a.rank.scoreFine,
              proof: a.rank.proven,
              skill: a.rank.overlap,
              at: a.row.createdAt,
              id: a.row.id,
            },
            {
              scoreFine: b.rank.scoreFine,
              proof: b.rank.proven,
              skill: b.rank.overlap,
              at: b.row.createdAt,
              id: b.row.id,
            },
          );
        }
        return (
          b.row.updatedAt.getTime() - a.row.updatedAt.getTime() ||
          (a.row.id < b.row.id ? -1 : a.row.id > b.row.id ? 1 : 0)
        );
      });

    const paged = paginateSlice(matched, requestedPage, pageSize);
    const vouchesByUser = await listNamedVouchesByUserIds(
      paged.items.map((item) => item.row.userId),
    );

    return {
      total: paged.total,
      truncated: rows.length >= RECALL_CAP,
      page: paged.page,
      pageSize: paged.pageSize,
      pageCount: paged.pageCount,
      sort,
      rankingVersion: RANKING_VERSION,
      job,
      interpreted,
      facets: buildSearchFacets(matched.map((item) => item.snapshot)),
      people: paged.items.map(({ row, snapshot, rank }) => {
        const slug = row.slug!;
        // The snapshot holds the site's details when they lead, so read from it.
        const recent = snapshot.experiences[0];
        return {
          slug,
          title: snapshot.profile.title,
          headline: snapshot.profile.headline,
          location: snapshot.profile.location,
          avatarUrl: row.avatarUrl,
          skills: snapshot.skills.slice(0, 8).map((s) => s.name),
          recentRole: recent
            ? { role: recent.role, company: recent.company }
            : null,
          yearsExperience: summarizeSnapshot(snapshot).yearsExperience,
          proof: proofKindsOf(snapshot),
          score: rank.score,
          reasons: rank.reasons,
          livefolioUrl: getPortfolioPublicUrl(slug),
          portfolioSiteUrl: siteLeadsSnapshot(snapshot.connectedPortfolio)
            ? portfolioSiteTrackingUrl(slug)
            : null,
          vouches: vouchesByUser.get(row.userId) ?? [],
        };
      }),
    };
  },
  {
    query: t.Object({
      q: t.Optional(t.String()),
      location: t.Optional(t.String()),
      skill: t.Optional(t.String()),
      proof: t.Optional(t.String()),
      minExperience: t.Optional(t.String()),
      maxExperience: t.Optional(t.String()),
      jobId: t.Optional(t.String()),
      sort: t.Optional(t.String()),
      references: t.Optional(t.String()),
      page: t.Optional(t.String()),
      pageSize: t.Optional(t.String()),
    }),
  },
);
