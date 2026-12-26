import Elysia from "elysia";
import { prisma } from "@/lib/prisma";
import { toErrorResponse } from "@/lib/service-error";
import { JOB_CARD_SELECT, quietSince, withPipeline } from "@/features/jobs/server/job-queries";
import { getJobStages, repairJobStages } from "@/features/jobs/server/job-stages";
import { stagesAwaitingApproval } from "@/features/jobs/lib/stages";
import { PIPELINE_STAGES } from "@/features/jobs/constants/labels";
import { isCompanyProfileComplete } from "@/features/organization/lib/company-profile";
import { canManageJobs, canManageOrganization } from "@/features/organization/lib/permissions";
import { loadCompanyScope } from "@/features/organization/server/scope";
import { parseDueDate } from "@/features/tasks/lib/tasks";

const TREND_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

function startOfUtcDay(date = new Date()) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

async function loadSetup(organizationId: string) {
  const [organization, members, invites, workspaces, jobs] = await Promise.all([
    prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: {
        name: true,
        description: true,
        websiteUrl: true,
        email: true,
        phone: true,
        address: true,
        industry: true,
        productsServices: true,
        socialLinks: true,
      },
    }),
    prisma.organizationMember.count({ where: { organizationId } }),
    prisma.organizationInvite.count({ where: { organizationId } }),
    prisma.workspace.count({ where: { organizationId } }),
    prisma.job.count({ where: { organizationId } }),
  ]);
  return {
    profile: isCompanyProfileComplete(organization),
    workspace: workspaces > 0,
    team: members > 1 || invites > 0,
    job: jobs > 0,
  };
}

export const overview = new Elysia({ prefix: "/overview" })
  .onError(({ error, set }) => {
    const refusal = toErrorResponse(error);
    if (!refusal) return;
    set.status = refusal.status;
    return refusal.body;
  })

  // What needs attention across the workspaces the viewer can open.
  // ?workspace narrows it, ?today is the viewer's calendar day.
  .get("/org/:orgSlug", async ({ request, params, query }) => {
    const scope = await loadCompanyScope(
      request,
      params.orgSlug,
      query.workspace || null,
    );
    const { organizationId, workspaceIds } = scope;
    const inScope = { organizationId, workspaceId: { in: workspaceIds } };
    const applications = { job: inScope };

    await repairJobStages(organizationId);
    const stages = await getJobStages(organizationId);
    const awaitingStageIds = stagesAwaitingApproval(stages).map((stage) => stage.id);
    const awaiting = { ...inScope, stageId: { in: awaitingStageIds } };
    const today = parseDueDate(query.today ?? null) ?? startOfUtcDay();
    const openTasks = { ...inScope, status: { not: "done" } };
    const trendStart = new Date(startOfUtcDay().getTime() - (TREND_DAYS - 1) * DAY_MS);

    const [
      active,
      awaitingApproval,
      quiet,
      tasks,
      overdueTasks,
      awaitingJobs,
      recentJobs,
      newApplicants,
      stageGroups,
      submitted,
      setup,
    ] = await Promise.all([
      prisma.job.count({ where: { ...inScope, status: "published" } }),
      prisma.job.count({ where: awaiting }),
      prisma.job.count({
        where: {
          ...inScope,
          status: { not: "closed" },
          lastActivityAt: { lt: quietSince() },
        },
      }),
      prisma.task.count({ where: openTasks }),
      prisma.task.count({ where: { ...openTasks, dueDate: { lt: today } } }),
      prisma.job.findMany({
        where: awaiting,
        select: JOB_CARD_SELECT,
        orderBy: [{ lastActivityAt: "asc" }, { id: "asc" }],
        take: 5,
      }),
      prisma.job.findMany({
        where: inScope,
        select: JOB_CARD_SELECT,
        orderBy: [{ lastActivityAt: "desc" }, { id: "asc" }],
        take: 8,
      }),
      prisma.application.findMany({
        where: { ...applications, stage: "new" },
        orderBy: { submittedAt: "desc" },
        take: 5,
        select: {
          id: true,
          submittedAt: true,
          user: { select: { name: true, avatar: true } },
          job: { select: { id: true, title: true } },
        },
      }),
      prisma.application.groupBy({
        by: ["stage"],
        where: applications,
        _count: { _all: true },
      }),
      prisma.application.findMany({
        where: { ...applications, submittedAt: { gte: trendStart } },
        select: { submittedAt: true },
      }),
      canManageOrganization(scope.role) ? loadSetup(organizationId) : null,
    ]);

    const byDay = new Map<string, number>();
    for (const row of submitted) {
      const day = row.submittedAt.toISOString().slice(0, 10);
      byDay.set(day, (byDay.get(day) ?? 0) + 1);
    }
    const byStage = new Map(stageGroups.map((row) => [row.stage, row._count._all]));

    return {
      permissions: {
        manageOrganization: canManageOrganization(scope.role),
        manageJobs: canManageJobs(scope.role),
      },
      counts: {
        active,
        awaitingApproval,
        newApplicants: byStage.get("new") ?? 0,
        openTasks: tasks,
        overdueTasks,
        quiet,
      },
      awaitingStageIds,
      stages,
      awaitingJobs,
      recentJobs: await withPipeline(recentJobs),
      newApplicants,
      pipeline: PIPELINE_STAGES.map((stage) => ({
        stage,
        count: byStage.get(stage) ?? 0,
      })),
      trend: Array.from({ length: TREND_DAYS }, (_, index) => {
        const date = new Date(trendStart.getTime() + index * DAY_MS)
          .toISOString()
          .slice(0, 10);
        return { date, count: byDay.get(date) ?? 0 };
      }),
      setup,
    };
  });
