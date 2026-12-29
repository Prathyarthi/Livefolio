import Elysia from "elysia";
import { prisma } from "@/lib/prisma";
import { ServiceError, toErrorResponse } from "@/lib/service-error";
import { getJobStages, repairJobStages } from "@/features/jobs/server/job-stages";
import { canManageOrganization, canViewReports } from "@/features/organization/lib/permissions";
import { assertPlanIncludes } from "@/features/organization/server/plan";
import { loadCompanyScope } from "@/features/organization/server/scope";
import { parsePeriod } from "@/features/reports/lib/periods";
import { stageTimes } from "@/features/reports/lib/stage-times";
import { localDay, parseDueDate } from "@/features/tasks/lib/tasks";

const DAY_MS = 24 * 60 * 60 * 1000;
const STUCK_SHOWN = 10;
/** Per person. The count covers all of them. */
const TASKS_SHOWN = 10;

export const reports = new Elysia({ prefix: "/reports" })
  .onError(({ error, set }) => {
    const refusal = toErrorResponse(error);
    if (!refusal) return;
    set.status = refusal.status;
    return refusal.body;
  })

  // How hiring runs in the workspaces the viewer can open. ?workspace narrows
  // it, ?days is the period, ?today is the viewer's calendar day.
  .get("/org/:orgSlug", async ({ request, params, query }) => {
    const scope = await loadCompanyScope(request, params.orgSlug, query.workspace || null);
    if (!canViewReports(scope.role)) throw new ServiceError(403, "Forbidden");
    assertPlanIncludes(scope.plan, "reports");
    const { organizationId, workspaceIds } = scope;
    const inScope = { organizationId, workspaceId: { in: workspaceIds } };
    const now = new Date();
    const since = new Date(now.getTime() - parsePeriod(query.days) * DAY_MS);
    const today = parseDueDate(query.today ?? null) ?? parseDueDate(localDay(now))!;

    await repairJobStages(organizationId);
    const runs = { organizationId, createdAt: { gte: since }, job: inScope };
    const [stages, jobs, events, tasks, runGroups, workflows] = await Promise.all([
      getJobStages(organizationId),
      prisma.job.findMany({
        where: inScope,
        select: {
          id: true,
          title: true,
          status: true,
          stageId: true,
          createdAt: true,
          publishedAt: true,
          lastActivityAt: true,
          workspace: { select: { name: true } },
          recruiter: { select: { name: true } },
        },
      }),
      // From the start, as a stay that ended in the period can begin before it.
      prisma.activityEvent.findMany({
        where: {
          organizationId,
          type: { in: ["job.created", "job.stage_changed"] },
          job: inScope,
        },
        select: { jobId: true, type: true, payload: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      }),
      prisma.task.findMany({
        where: { ...inScope, status: { not: "done" }, dueDate: { lt: today } },
        select: {
          id: true,
          title: true,
          dueDate: true,
          assignee: { select: { id: true, name: true, avatar: true } },
          job: { select: { id: true, title: true } },
        },
        orderBy: [{ dueDate: "asc" }, { id: "asc" }],
      }),
      prisma.workflowRun.groupBy({
        by: ["workflowId", "status"],
        where: runs,
        _count: { _all: true },
      }),
      prisma.workflow.findMany({
        where: { organizationId, runs: { some: runs } },
        select: { id: true, name: true, workspaceId: true },
      }),
    ]);

    const times = stageTimes({ stages, jobs, events, since, now });
    const stageById = new Map(stages.map((stage) => [stage.id, stage]));
    const jobById = new Map(jobs.map((job) => [job.id, job]));

    const people = new Map<string, { person: (typeof tasks)[number]["assignee"]; tasks: typeof tasks }>();
    for (const task of tasks) {
      const key = task.assignee?.id ?? "";
      const entry = people.get(key) ?? { person: task.assignee, tasks: [] };
      entry.tasks.push(task);
      people.set(key, entry);
    }

    const countRuns = (workflowId: string, status?: string) =>
      runGroups
        .filter((row) => row.workflowId === workflowId && (!status || row.status === status))
        .reduce((sum, row) => sum + row._count._all, 0);

    return {
      jobs: jobs.length,
      stages: times.stages.map((time) => {
        const { name, category } = stageById.get(time.stageId)!;
        return { ...time, name, status: category };
      }),
      stuckTotal: times.stuck.length,
      stuck: times.stuck.slice(0, STUCK_SHOWN).map(({ jobId, stageId, days }) => {
        const job = jobById.get(jobId)!;
        return {
          id: jobId,
          title: job.title,
          status: job.status,
          stage: stageById.get(stageId)!.name,
          workspace: job.workspace.name,
          recruiter: job.recruiter?.name ?? null,
          days,
        };
      }),
      overdue: [...people.values()]
        .map(({ person, tasks: late }) => ({
          person,
          total: late.length,
          tasks: late.slice(0, TASKS_SHOWN).map(({ id, title, dueDate, job }) => ({
            id,
            title,
            dueDate,
            job,
          })),
        }))
        .sort((a, b) => b.total - a.total),
      workflows: workflows
        .map(({ id, name, workspaceId }) => ({
          id,
          name,
          runs: countRuns(id),
          failed: countRuns(id, "failed"),
          canOpen:
            canManageOrganization(scope.role) ||
            (workspaceId !== null && workspaceIds.includes(workspaceId)),
        }))
        .sort((a, b) => b.runs - a.runs || a.name.localeCompare(b.name)),
    };
  });
