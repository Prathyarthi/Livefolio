import { prisma } from "@/lib/prisma";
import type { ApplicationSnapshotData } from "@/features/applications/lib/types";
import type { JobRequirementInput } from "@/features/applications/lib/search";
import {
  buildSearchIndexFields,
  searchIndexKey,
} from "@/features/applications/lib/search-index";
import type { JobSearchProfile } from "@/features/jobs/lib/search-profile";
import {
  buildCandidateSkillsText,
  buildJobEmbeddingText,
  computeSemanticTermScoresBatch,
} from "@/features/search/lib/embeddings";
import {
  ensureApplicationSimilarities,
  ensureJobEmbedding,
} from "@/features/search/server/vector-store";

const BATCH_SIZE = 100;

function staleWhere(jobId: string, key: string) {
  return {
    jobId,
    OR: [{ searchKey: null }, { searchKey: { not: key } }],
  };
}

/**
 * Re-score applications whose stored search fields are out of date, at most
 * `limit` per call so a request or cron tick stays bounded. Returns how many
 * are still pending; callers keep calling until it reaches zero.
 */
export async function refreshStaleSearchIndex(
  job: { id: string; title?: string; description?: string; requirements: JobRequirementInput[] },
  profile: JobSearchProfile | null,
  limit: number,
): Promise<{ key: string; pending: number }> {
  const key = searchIndexKey(profile, job.requirements);
  let processed = 0;

  let jobVector: number[] | null = null;
  let jobVectorLoaded = false;

  while (processed < limit) {
    const rows = await prisma.application.findMany({
      where: staleWhere(job.id, key),
      select: {
        id: true,
        portfolioId: true,
        submittedAt: true,
        coverNote: true,
        user: { select: { name: true, email: true } },
        snapshot: { select: { data: true } },
      },
      orderBy: [{ submittedAt: "asc" }, { id: "asc" }],
      take: Math.min(BATCH_SIZE, limit - processed),
    });
    if (rows.length === 0) break;

    if (!jobVectorLoaded) {
      jobVectorLoaded = true;
      const jobMeta =
        job.title != null
          ? { title: job.title, description: job.description ?? null }
          : await prisma.job.findUnique({
              where: { id: job.id },
              select: { title: true, description: true },
            });
      if (jobMeta) {
        const jobText = buildJobEmbeddingText({
          title: jobMeta.title,
          description: jobMeta.description,
          searchProfile: profile,
        });
        jobVector = await ensureJobEmbedding(job.id, jobText);
      }
    }

    const snapshotRows = rows
      .filter((r) => Boolean(r.snapshot?.data))
      .map((r) => ({
        id: r.id,
        snapshot: r.snapshot!.data as ApplicationSnapshotData,
      }));

    const similarities = jobVector
      ? await ensureApplicationSimilarities(job.id, jobVector, snapshotRows)
      : new Map<string, number>();

    const skillTerms = profile
      ? [
          ...profile.mustHaves,
          ...profile.niceToHaves,
          ...profile.domains,
          ...(profile.education ? [profile.education] : []),
        ]
      : [];
    const termScores =
      skillTerms.length > 0
        ? await computeSemanticTermScoresBatch(
            skillTerms,
            snapshotRows.map((r) => ({
              id: r.id,
              skillsText: buildCandidateSkillsText(r.snapshot),
            })),
          )
        : new Map<string, Record<string, number>>();

    const portfolioIds = [
      ...new Set(rows.map((row) => row.portfolioId).filter((id): id is string => Boolean(id))),
    ];
    const portfolios =
      portfolioIds.length > 0
        ? await prisma.portfolio.findMany({
            where: { id: { in: portfolioIds } },
            select: { id: true, updatedAt: true },
          })
        : [];
    const updatedAtByPortfolio = new Map(portfolios.map((p) => [p.id, p.updatedAt]));

    const batch = rows.map((row) => ({
      id: row.id,
      ...buildSearchIndexFields(
        (row.snapshot?.data as ApplicationSnapshotData | undefined) ?? null,
        {
          key,
          profile,
          requirements: job.requirements,
          name: row.user.name,
          email: row.user.email,
          coverNote: row.coverNote,
          profileUpdatedAt: row.portfolioId
            ? (updatedAtByPortfolio.get(row.portfolioId) ?? null)
            : null,
          submittedAt: row.submittedAt,
          semanticSimilarity: similarities.get(row.id) ?? null,
          semanticTermScores: termScores?.get(row.id) ?? null,
        },
      ),
    }));
    // A single statement per batch: per-row updates in one transaction can outlive Prisma's 5s transaction timeout.
    await prisma.$executeRaw`
      UPDATE applications AS a SET
        "searchKey" = x."searchKey",
        "rankScore" = x."rankScore",
        "rankScoreFine" = x."rankScoreFine",
        "rankProof" = x."rankProof",
        "rankOverlap" = x."rankOverlap",
        "profileUpdatedAt" = x."profileUpdatedAt",
        "rankReasons" = x."rankReasons",
        "searchText" = x."searchText",
        "searchSummary" = x."searchSummary",
        "searchEvidence" = x."searchEvidence",
        "matchedRequirements" = x."matchedRequirements",
        "yearsExperience" = x."yearsExperience",
        "proofKinds" = x."proofKinds",
        "skillNames" = x."skillNames",
        "locationLabel" = x."locationLabel"
      FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb) AS x(
        id text,
        "searchKey" text,
        "rankScore" int,
        "rankScoreFine" double precision,
        "rankProof" double precision,
        "rankOverlap" double precision,
        "profileUpdatedAt" timestamp(3),
        "rankReasons" text[],
        "searchText" text,
        "searchSummary" jsonb,
        "searchEvidence" jsonb,
        "matchedRequirements" text[],
        "yearsExperience" int,
        "proofKinds" text[],
        "skillNames" text[],
        "locationLabel" text
      )
      WHERE a.id = x.id AND a."jobId" = ${job.id}
    `;
    processed += rows.length;
  }

  const pending = await prisma.application.count({
    where: staleWhere(job.id, key),
  });
  return { key, pending };
}
