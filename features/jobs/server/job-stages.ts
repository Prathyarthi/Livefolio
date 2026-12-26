import type { Prisma } from "@/db/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { DEFAULT_JOB_STAGES } from "@/features/jobs/lib/stages";
import { RANK_STEP, rankBetween, rankForTop } from "@/features/board/lib/rank";

type Db = Prisma.TransactionClient | typeof prisma;

const STAGE_SELECT = {
  id: true,
  name: true,
  category: true,
  sortOrder: true,
} as const;

export async function createDefaultJobStages(db: Db, organizationId: string) {
  await db.jobStage.createMany({
    data: DEFAULT_JOB_STAGES.map((stage, sortOrder) => ({
      ...stage,
      organizationId,
      sortOrder,
    })),
    skipDuplicates: true,
  });
}

/** Board columns in order. Creates the defaults for a company that has none. */
export async function getJobStages(organizationId: string) {
  const query = {
    where: { organizationId },
    select: STAGE_SELECT,
    orderBy: [{ sortOrder: "asc" as const }, { id: "asc" as const }],
  };
  const stages = await prisma.jobStage.findMany(query);
  if (stages.length > 0) return stages;
  await createDefaultJobStages(prisma, organizationId);
  return prisma.jobStage.findMany(query);
}

/**
 * Puts jobs back in a column that matches their status. Only needed for rows
 * written by a version of the app that did not know about stages, such as the
 * one still serving traffic while a deploy rolls out.
 */
export async function repairJobStages(organizationId: string) {
  const broken = await prisma.$queryRaw<unknown[]>`
    SELECT 1 FROM "jobs" j
    LEFT JOIN "job_stages" s ON s."id" = j."stageId"
    WHERE j."organizationId" = ${organizationId}
      AND (s."id" IS NULL OR s."category" <> j."status")
    LIMIT 1`;
  if (broken.length === 0) return;
  await prisma.$executeRaw`
    UPDATE "jobs" j
    SET "stageId" = target."id"
    FROM (
      SELECT DISTINCT ON ("category") "id", "category"
      FROM "job_stages"
      WHERE "organizationId" = ${organizationId}
      ORDER BY "category", "sortOrder", "id"
    ) target
    WHERE j."organizationId" = ${organizationId}
      AND target."category" = j."status"
      AND NOT EXISTS (
        SELECT 1 FROM "job_stages" s
        WHERE s."id" = j."stageId" AND s."category" = j."status"
      )`;
}

/** Position for a job in a column: under `afterId`, or at the top without one. */
export async function jobRankInStage(
  tx: Prisma.TransactionClient,
  input: { stageId: string; jobId: string | null; afterId?: string | null },
): Promise<number> {
  const others = {
    stageId: input.stageId,
    ...(input.jobId ? { id: { not: input.jobId } } : {}),
  };
  const place = async () => {
    const anchor =
      input.afterId && input.afterId !== input.jobId
        ? await tx.job.findFirst({
            where: { id: input.afterId, stageId: input.stageId },
            select: { id: true, boardRank: true },
          })
        : null;
    if (!anchor) {
      const { _min } = await tx.job.aggregate({
        where: others,
        _min: { boardRank: true },
      });
      return rankForTop(_min.boardRank);
    }
    const next = await tx.job.findFirst({
      where: {
        AND: [
          others,
          {
            OR: [
              { boardRank: { gt: anchor.boardRank } },
              { boardRank: anchor.boardRank, id: { gt: anchor.id } },
            ],
          },
        ],
      },
      orderBy: [{ boardRank: "asc" }, { id: "asc" }],
      select: { boardRank: true },
    });
    return rankBetween(anchor.boardRank, next?.boardRank ?? null);
  };

  const rank = await place();
  if (rank !== null) return rank;
  await tx.$executeRaw`
    UPDATE "jobs" j SET "boardRank" = numbered."rank"
    FROM (
      SELECT "id", ROW_NUMBER() OVER (ORDER BY "boardRank", "id") * ${RANK_STEP}::float8 AS "rank"
      FROM "jobs" WHERE "stageId" = ${input.stageId}
    ) numbered
    WHERE numbered."id" = j."id"`;
  return (await place()) ?? RANK_STEP;
}
