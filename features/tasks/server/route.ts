import Elysia, { t } from "elysia";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { ServiceError, toErrorResponse } from "@/lib/service-error";
import { JOB_PRIORITIES } from "@/features/jobs/lib/stages";
import { loadCompanyScope } from "@/features/organization/server/scope";
import {
  TASK_STATUSES,
  canDeleteTask,
  canEditTask,
} from "@/features/tasks/lib/tasks";
import {
  TASK_SELECT,
  createTask,
  deleteTask,
  updateTask,
} from "@/features/tasks/server/task-service";

const MAX_TASKS = 200;

const taskBody = {
  description: t.Optional(t.Nullable(t.String({ maxLength: 10000 }))),
  status: t.Optional(t.Union(TASK_STATUSES.map((v) => t.Literal(v)))),
  priority: t.Optional(t.Union(JOB_PRIORITIES.map((v) => t.Literal(v)))),
  dueDate: t.Optional(t.Nullable(t.String({ maxLength: 10 }))),
  assigneeId: t.Optional(t.Nullable(t.String({ minLength: 1, maxLength: 64 }))),
};

async function requireUserId(request: Request) {
  const session = await getSession(request);
  if (!session) throw new ServiceError(401, "Unauthorized");
  return session.userId;
}

export const tasks = new Elysia({ prefix: "/tasks" })
  .onError(({ error, set }) => {
    const refusal = toErrorResponse(error);
    if (!refusal) return;
    set.status = refusal.status;
    return refusal.body;
  })

  // Tasks in the workspaces the viewer can open. ?job, ?workspace, ?assignee=me, ?open=1
  .get("/org/:orgSlug", async ({ request, params, query }) => {
    const scope = await loadCompanyScope(
      request,
      params.orgSlug,
      query.workspace || null,
    );
    const rows = await prisma.task.findMany({
      where: {
        organizationId: scope.organizationId,
        workspaceId: { in: scope.workspaceIds },
        ...(query.job ? { jobId: query.job } : {}),
        ...(query.assignee
          ? { assigneeId: query.assignee === "me" ? scope.userId : query.assignee }
          : {}),
        ...(query.open === "1" ? { status: { not: "done" } } : {}),
      },
      select: TASK_SELECT,
      orderBy: query.job
        ? [{ boardRank: "asc" }, { id: "asc" }]
        : [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
      take: MAX_TASKS,
    });
    return rows.map((task) => {
      const owner = {
        createdById: task.createdById,
        assigneeId: task.assignee?.id ?? null,
      };
      return {
        ...task,
        canEdit: canEditTask(scope.role, scope.userId, owner),
        canDelete: canDeleteTask(scope.role, scope.userId, owner),
      };
    });
  })

  .post(
    "/org/:orgSlug",
    async ({ request, params, body }) => {
      const scope = await loadCompanyScope(request, params.orgSlug);
      return createTask({
        organization: scope.organization,
        actorId: scope.userId,
        task: body,
      });
    },
    {
      body: t.Object({
        ...taskBody,
        title: t.String({ minLength: 1, maxLength: 200 }),
        jobId: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
        workspaceId: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
      }),
    },
  )

  .patch(
    "/id/:id",
    async ({ request, params, body }) =>
      updateTask({
        taskId: params.id,
        actorId: await requireUserId(request),
        changes: body,
      }),
    {
      body: t.Object({
        ...taskBody,
        title: t.Optional(t.String({ minLength: 1, maxLength: 200 })),
        afterId: t.Optional(t.Nullable(t.String({ maxLength: 64 }))),
      }),
    },
  )

  .delete("/id/:id", async ({ request, params }) => {
    await deleteTask({ taskId: params.id, actorId: await requireUserId(request) });
    return { ok: true };
  });
