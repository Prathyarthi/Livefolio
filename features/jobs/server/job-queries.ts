import type { Prisma } from "@/db/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  QUIET_JOB_DAYS,
  UNASSIGNED,
  type JobFilters,
  type JobSort,
} from "@/features/jobs/lib/job-filters";
import { getJobStages, repairJobStages } from "@/features/jobs/server/job-stages";

const PERSON_SELECT = { id: true, name: true, avatar: true } as const;

/** Only what a card or a row shows. Descriptions stay out of list responses. */
export const JOB_CARD_SELECT = {
  id: true,
  title: true,
  slug: true,
  status: true,
  stageId: true,
  priority: true,
  department: true,
  location: true,
  employmentType: true,
  workplaceType: true,
  applicationDeadline: true,
  publishedAt: true,
  createdAt: true,
  lastActivityAt: true,
  customFields: true,
  workspace: { select: { id: true, name: true } },
  recruiter: { select: PERSON_SELECT },
  hiringManager: { select: PERSON_SELECT },
  _count: {
    select: {
      applications: true,
      tasks: { where: { status: { not: "done" } } },
    },
  },
} satisfies Prisma.JobSelect;

/** `workspaceIds` must already be limited to what the viewer can open. */
export function jobWhere(
  scope: { organizationId: string; workspaceIds: string[] },
  filters: JobFilters,
): Prisma.JobWhereInput {
  const person = (value: string | null) =>
    value === null ? undefined : value === UNASSIGNED ? null : value;
  return {
    organizationId: scope.organizationId,
    workspaceId: { in: scope.workspaceIds },
    ...(filters.stages.length ? { stageId: { in: filters.stages } } : {}),
    ...(filters.priorities.length ? { priority: { in: filters.priorities } } : {}),
    recruiterId: person(filters.recruiter),
    hiringManagerId: person(filters.hiringManager),
    ...(filters.department
      ? { department: { equals: filters.department, mode: "insensitive" } }
      : {}),
    // Matches one entry of the list, whatever else it holds.
    ...(filters.field ? { customFields: { array_contains: [filters.field] } } : {}),
    AND: [
      ...(filters.statuses.length ? [{ status: { in: filters.statuses } }] : []),
      ...(filters.quiet
        ? [{ lastActivityAt: { lt: quietSince() }, status: { not: "closed" } }]
        : []),
      ...(filters.q
        ? [
            {
              OR: (["title", "department", "location"] as const).map((field) => ({
                [field]: { contains: filters.q, mode: "insensitive" as const },
              })),
            },
          ]
        : []),
    ],
  };
}

export function quietSince() {
  return new Date(Date.now() - QUIET_JOB_DAYS * 24 * 60 * 60 * 1000);
}

function orderBy(sort: JobSort, dir: "asc" | "desc"): Prisma.JobOrderByWithRelationInput[] {
  const primary: Record<JobSort, Prisma.JobOrderByWithRelationInput> = {
    activity: { lastActivityAt: dir },
    created: { createdAt: dir },
    title: { title: dir },
    stage: { stage: { sortOrder: dir } },
    applicants: { applications: { _count: dir } },
    deadline: { applicationDeadline: { sort: dir, nulls: "last" } },
  };
  return [primary[sort], { id: "asc" }];
}

/** Adds how many candidates each job has in each stage. */
export async function withPipeline<T extends { id: string }>(jobs: T[]) {
  const groups = jobs.length
    ? await prisma.application.groupBy({
        by: ["jobId", "stage"],
        where: { jobId: { in: jobs.map((job) => job.id) } },
        _count: { _all: true },
      })
    : [];
  const byJob = new Map<string, Record<string, number>>();
  for (const row of groups) {
    const counts = byJob.get(row.jobId) ?? {};
    counts[row.stage] = row._count._all;
    byJob.set(row.jobId, counts);
  }
  return jobs.map((job) => ({ ...job, pipeline: byJob.get(job.id) ?? {} }));
}

/** Stages with how many jobs match, ignoring the stage filter itself. */
async function stagesWithCounts(
  scope: { organizationId: string; workspaceIds: string[] },
  filters: JobFilters,
) {
  await repairJobStages(scope.organizationId);
  const [stages, groups] = await Promise.all([
    getJobStages(scope.organizationId),
    prisma.job.groupBy({
      by: ["stageId"],
      where: jobWhere(scope, { ...filters, stages: [] }),
      _count: { _all: true },
    }),
  ]);
  const counts = new Map(groups.map((row) => [row.stageId, row._count._all]));
  return stages.map((stage) => ({ ...stage, count: counts.get(stage.id) ?? 0 }));
}

export async function searchJobs(input: {
  organizationId: string;
  workspaceIds: string[];
  filters: JobFilters;
  sort: JobSort;
  dir: "asc" | "desc";
  page: number;
  pageSize: number;
}) {
  const { filters, pageSize } = input;
  const where = jobWhere(input, filters);
  const stages = await stagesWithCounts(input, filters);
  const total = await prisma.job.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(input.page, pageCount);
  const jobs = await prisma.job.findMany({
    where,
    select: JOB_CARD_SELECT,
    orderBy: orderBy(input.sort, input.dir),
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  return { jobs: await withPipeline(jobs), total, page, pageSize, pageCount, stages };
}

/** One column per stage, each with its first `perStage` jobs in board order. */
export async function loadJobBoard(input: {
  organizationId: string;
  workspaceIds: string[];
  filters: JobFilters;
  perStage: number;
}) {
  const { filters } = input;
  const stages = await stagesWithCounts(input, filters);
  const shown = filters.stages.length
    ? stages.filter((stage) => filters.stages.includes(stage.id))
    : stages;
  const columns = await Promise.all(
    shown.map(async (stage) => ({
      ...stage,
      jobs: stage.count
        ? await prisma.job.findMany({
            where: jobWhere(input, { ...filters, stages: [stage.id] }),
            select: JOB_CARD_SELECT,
            orderBy: [{ boardRank: "asc" }, { id: "asc" }],
            take: input.perStage,
          })
        : [],
    })),
  );
  const jobs = new Map(
    (await withPipeline(columns.flatMap((column) => column.jobs))).map((job) => [job.id, job]),
  );
  return {
    columns: columns.map((column) => ({
      ...column,
      jobs: column.jobs.flatMap((job) => jobs.get(job.id) ?? []),
    })),
  };
}

export async function listJobDepartments(organizationId: string, workspaceIds: string[]) {
  const rows = await prisma.job.findMany({
    where: { organizationId, workspaceId: { in: workspaceIds }, department: { not: null } },
    distinct: ["department"],
    select: { department: true },
    orderBy: { department: "asc" },
    take: 200,
  });
  return rows.map((row) => row.department!);
}
