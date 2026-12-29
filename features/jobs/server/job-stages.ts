import type { Prisma } from "@/db/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { usesStage } from "@/features/workflows/lib/definition";
import { withOrganizationLock } from "@/lib/org-entitlements";
import { ServiceError } from "@/lib/service-error";
import {
  DEFAULT_JOB_STAGES,
  checkStageList,
  type StageInput,
} from "@/features/jobs/lib/stages";
import { RANK_STEP, rankBetween, rankForTop } from "@/features/board/lib/rank";

type Db = Prisma.TransactionClient | typeof prisma;

const STAGE_SELECT = {
  id: true,
  name: true,
  category: true,
  sortOrder: true,
  jobLimit: true,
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

/** Stages with how many jobs each one holds across the whole company. */
export async function getJobStagesWithCounts(organizationId: string) {
  await repairJobStages(organizationId);
  const [stages, groups] = await Promise.all([
    getJobStages(organizationId),
    prisma.job.groupBy({
      by: ["stageId"],
      where: { organizationId },
      _count: { _all: true },
    }),
  ]);
  const counts = new Map(groups.map((row) => [row.stageId, row._count._all]));
  return stages.map((stage) => ({ ...stage, count: counts.get(stage.id) ?? 0 }));
}

/**
 * Saves the whole list of stages in board order. Stages to delete are named, so
 * one that someone else just added is never dropped by accident.
 */
export async function saveJobStages(input: {
  organizationId: string;
  stages: StageInput[];
  removed: Array<{ id: string; moveTo?: string | null }>;
}) {
  const { organizationId } = input;
  await withOrganizationLock(organizationId, async (tx) => {
    // Jobs can't enter a stage while it is being changed or deleted.
    await tx.$queryRaw`SELECT 1 FROM "job_stages" WHERE "organizationId" = ${organizationId} FOR UPDATE`;
    const current = await tx.jobStage.findMany({
      where: { organizationId },
      select: STAGE_SELECT,
    });
    const checked = checkStageList(current, input.stages);
    if (!checked.ok) throw new ServiceError(400, checked.error);

    const kept = new Map(
      current
        .filter((stage) => checked.stages.some((item) => item.id === stage.id))
        .map((stage) => [stage.id, stage]),
    );
    const removed = new Map(input.removed.map((item) => [item.id, item.moveTo ?? null]));
    const workflows = await tx.workflow.findMany({
      where: { organizationId, enabled: true },
      select: { name: true, definition: true },
    });
    for (const stage of current) {
      if (kept.has(stage.id)) continue;
      const user = workflows.find((item) => usesStage(item.definition, stage.id));
      if (user) {
        throw new ServiceError(
          409,
          `The workflow ${user.name} uses ${stage.name}. Change or turn off the workflow first.`,
        );
      }
      if (!removed.has(stage.id)) {
        throw new ServiceError(409, "Someone else changed the stages. Reload and try again.");
      }
      const jobs = await tx.job.count({ where: { stageId: stage.id } });
      if (jobs > 0) {
        const target = kept.get(removed.get(stage.id) ?? "");
        if (!target || target.category !== stage.category) {
          throw new ServiceError(409, `Choose where the jobs in ${stage.name} should go`);
        }
        await tx.$executeRaw`
          UPDATE "jobs" j
          SET "stageId" = ${target.id}, "boardRank" = base."last" + moved."n" * ${RANK_STEP}::float8
          FROM (
            SELECT "id", ROW_NUMBER() OVER (ORDER BY "boardRank", "id") AS "n"
            FROM "jobs" WHERE "stageId" = ${stage.id}
          ) moved,
          (
            SELECT COALESCE(MAX("boardRank"), 0) AS "last"
            FROM "jobs" WHERE "stageId" = ${target.id}
          ) base
          WHERE moved."id" = j."id"`;
      }
      await tx.jobStage.delete({ where: { id: stage.id } });
    }

    // Names are unique, so two stages can only swap names by way of a third.
    for (const item of checked.stages) {
      if (item.id && kept.get(item.id)?.name !== item.name) {
        await tx.jobStage.update({ where: { id: item.id }, data: { name: item.id } });
      }
    }
    for (const [sortOrder, { id, name, category, jobLimit }] of checked.stages.entries()) {
      if (id) {
        await tx.jobStage.update({ where: { id }, data: { name, sortOrder, jobLimit } });
      } else {
        await tx.jobStage.create({
          data: { organizationId, name, category, sortOrder, jobLimit },
        });
      }
    }
  });
}
