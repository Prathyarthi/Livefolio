import type { Prisma } from "@/db/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/notifications";
import { ServiceError } from "@/lib/service-error";
import { recordActivity, type WorkflowSource } from "@/features/activity/server/record";
import type { ActivityInput } from "@/features/activity/lib/types";
import { RANK_STEP, rankBetween, rankForTop } from "@/features/board/lib/rank";
import { requireWorkspaceAccess } from "@/features/organization/lib/org-access";
import { jobPath, orgPath } from "@/features/organization/lib/paths";
import { usersWithWorkspaceAccess } from "@/features/organization/server/people";
import { canDeleteTask, canEditTask, parseDueDate } from "@/features/tasks/lib/tasks";

const PERSON_SELECT = { id: true, name: true, avatar: true } as const;

export const TASK_SELECT = {
  id: true,
  title: true,
  description: true,
  status: true,
  priority: true,
  dueDate: true,
  completedAt: true,
  createdAt: true,
  workspaceId: true,
  createdById: true,
  assignee: { select: PERSON_SELECT },
  job: { select: { id: true, title: true } },
} satisfies Prisma.TaskSelect;

export type TaskFieldsInput = {
  title?: string;
  description?: string | null;
  status?: string;
  priority?: string;
  dueDate?: string | null;
  assigneeId?: string | null;
};

function taskFieldData(input: TaskFieldsInput) {
  const data: { title?: string; description?: string | null; dueDate?: Date | null } = {};
  if (input.title !== undefined) {
    data.title = input.title.trim();
    if (!data.title) throw new ServiceError(400, "Task title is required");
  }
  if (input.description !== undefined) {
    data.description = input.description?.trim() || null;
  }
  if (input.dueDate !== undefined) {
    data.dueDate = parseDueDate(input.dueDate);
    if (input.dueDate && !data.dueDate) throw new ServiceError(400, "Invalid due date");
  }
  return data;
}

async function assigneeName(
  organizationId: string,
  workspaceId: string,
  assigneeId: string | null | undefined,
) {
  if (!assigneeId) return null;
  const people = await usersWithWorkspaceAccess(organizationId, workspaceId, [assigneeId]);
  const name = people.get(assigneeId);
  if (name === undefined) {
    throw new ServiceError(400, "That person does not have access to this workspace");
  }
  return name;
}

/** Tasks are ordered inside one status of one job, or of one workspace. */
async function taskRank(
  tx: Prisma.TransactionClient,
  input: {
    workspaceId: string;
    jobId: string | null;
    status: string;
    taskId: string | null;
    afterId?: string | null;
  },
): Promise<number> {
  const column = {
    workspaceId: input.workspaceId,
    jobId: input.jobId,
    status: input.status,
  };
  const siblings = await tx.task.findMany({
    where: column,
    orderBy: [{ boardRank: "asc" }, { id: "asc" }],
    select: { id: true, boardRank: true },
  });
  const others = siblings.filter((task) => task.id !== input.taskId);
  const index = input.afterId ? others.findIndex((task) => task.id === input.afterId) : -1;
  if (index === -1) return rankForTop(others[0]?.boardRank ?? null);

  const rank = rankBetween(others[index].boardRank, others[index + 1]?.boardRank ?? null);
  if (rank !== null) return rank;
  for (const [position, task] of others.entries()) {
    await tx.task.update({
      where: { id: task.id },
      data: { boardRank: (position + 1) * RANK_STEP },
      select: { id: true },
    });
  }
  return (index + 1.5) * RANK_STEP;
}

function notifyAssignee(input: {
  actorId: string | null;
  assigneeId: string | null | undefined;
  orgSlug: string;
  jobId: string | null;
  title: string;
}) {
  if (!input.assigneeId || input.assigneeId === input.actorId) return;
  void notify({
    userId: input.assigneeId,
    type: "task.assigned",
    title: `New task: ${input.title}`,
    href: input.jobId
      ? jobPath(input.orgSlug, input.jobId, "tasks")
      : orgPath(input.orgSlug, "dashboard"),
  });
}

export async function createTask(input: {
  organization: { id: string; slug: string };
  actorId: string;
  task: TaskFieldsInput & { title: string; jobId?: string; workspaceId?: string };
  /** Set when a workflow adds the task on behalf of `actorId`. */
  workflow?: WorkflowSource;
  /** A fixed id, so a retried step can't add the same task twice. */
  id?: string;
}) {
  const { organization, actorId, task, workflow } = input;
  const job = task.jobId
    ? await prisma.job.findFirst({
        where: { id: task.jobId, organizationId: organization.id },
        select: { id: true, workspaceId: true },
      })
    : null;
  if (task.jobId && !job) throw new ServiceError(404, "Job not found");
  const workspaceId = job?.workspaceId ?? task.workspaceId;
  if (!workspaceId) throw new ServiceError(400, "Choose a job or a workspace");
  const access = await requireWorkspaceAccess(organization.id, workspaceId, actorId);
  if (!access) throw new ServiceError(403, "Forbidden");

  const fields = taskFieldData(task);
  const assignee = await assigneeName(organization.id, workspaceId, task.assigneeId);
  const status = task.status ?? "todo";
  const jobId = job?.id ?? null;

  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.task.create({
      data: {
        ...(input.id ? { id: input.id } : {}),
        ...fields,
        title: fields.title!,
        organizationId: organization.id,
        workspaceId,
        jobId,
        createdById: actorId,
        assigneeId: task.assigneeId ?? null,
        status,
        priority: task.priority ?? "none",
        completedAt: status === "done" ? new Date() : null,
        boardRank: await taskRank(tx, { workspaceId, jobId, status, taskId: null }),
      },
      select: TASK_SELECT,
    });
    const events: ActivityInput[] = [
      { type: "task.created", payload: { title: row.title } },
    ];
    if (assignee) {
      events.push({
        type: "task.assigned",
        payload: { title: row.title, from: null, to: assignee },
      });
    }
    await recordActivity(
      tx,
      {
        organizationId: organization.id,
        workspaceId,
        jobId,
        entityType: "task",
        entityId: row.id,
        actorId,
        workflow,
      },
      events,
    );
    return row;
  });

  notifyAssignee({
    actorId: workflow ? null : actorId,
    assigneeId: task.assigneeId,
    orgSlug: organization.slug,
    jobId,
    title: created.title,
  });
  return created;
}

export async function updateTask(input: {
  taskId: string;
  actorId: string;
  changes: TaskFieldsInput & { afterId?: string | null };
}) {
  const { taskId, actorId, changes } = input;
  const seen = await prisma.task.findUnique({
    where: { id: taskId },
    select: { organizationId: true, workspaceId: true },
  });
  if (!seen) throw new ServiceError(404, "Task not found");
  const { organizationId, workspaceId } = seen;
  const access = await requireWorkspaceAccess(organizationId, workspaceId, actorId);
  if (!access) throw new ServiceError(404, "Task not found");

  const fields = taskFieldData(changes);
  const nextAssignee = await assigneeName(organizationId, workspaceId, changes.assigneeId);

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "tasks" WHERE "id" = ${taskId} FOR UPDATE`;
    const task = await tx.task.findUnique({
      where: { id: taskId },
      include: {
        assignee: { select: { name: true } },
        organization: { select: { slug: true } },
      },
    });
    if (!task) throw new ServiceError(404, "Task not found");
    if (!canEditTask(access.role, actorId, task)) throw new ServiceError(403, "Forbidden");

    const title = fields.title ?? task.title;
    const events: ActivityInput[] = [];
    const data: Prisma.TaskUncheckedUpdateInput = { ...fields };

    const status = changes.status ?? task.status;
    const moved = status !== task.status;
    if (moved) {
      data.status = status;
      data.completedAt = status === "done" ? new Date() : null;
      events.push({
        type: "task.status_changed",
        payload: { title, from: task.status, to: status },
      });
    }
    if (moved || changes.afterId !== undefined) {
      data.boardRank = await taskRank(tx, {
        workspaceId,
        jobId: task.jobId,
        status,
        taskId,
        afterId: changes.afterId,
      });
    }

    const reassigned =
      changes.assigneeId !== undefined && changes.assigneeId !== task.assigneeId;
    if (reassigned) {
      data.assigneeId = changes.assigneeId;
      events.push({
        type: "task.assigned",
        payload: { title, from: task.assignee?.name ?? null, to: nextAssignee },
      });
    }

    const edited: string[] = [];
    if (fields.title !== undefined && fields.title !== task.title) edited.push("title");
    if (fields.description !== undefined && fields.description !== task.description) {
      edited.push("description");
    }
    if (
      fields.dueDate !== undefined &&
      fields.dueDate?.getTime() !== task.dueDate?.getTime()
    ) {
      edited.push("dueDate");
    }
    if (changes.priority !== undefined && changes.priority !== task.priority) {
      data.priority = changes.priority;
      edited.push("priority");
    }
    if (edited.length > 0) {
      events.push({ type: "task.updated", payload: { title, fields: edited } });
    }

    const saved = await tx.task.update({
      where: { id: taskId },
      data,
      select: TASK_SELECT,
    });
    await recordActivity(
      tx,
      {
        organizationId,
        workspaceId,
        jobId: task.jobId,
        entityType: "task",
        entityId: taskId,
        actorId,
      },
      events,
    );
    return { saved, reassigned, orgSlug: task.organization.slug, jobId: task.jobId };
  });

  if (result.reassigned) {
    notifyAssignee({
      actorId,
      assigneeId: changes.assigneeId,
      orgSlug: result.orgSlug,
      jobId: result.jobId,
      title: result.saved.title,
    });
  }
  return result.saved;
}

export async function deleteTask(input: { taskId: string; actorId: string }) {
  const { taskId, actorId } = input;
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: {
      organizationId: true,
      workspaceId: true,
      jobId: true,
      title: true,
      createdById: true,
    },
  });
  if (!task) throw new ServiceError(404, "Task not found");
  const access = await requireWorkspaceAccess(
    task.organizationId,
    task.workspaceId,
    actorId,
  );
  if (!access) throw new ServiceError(404, "Task not found");
  if (!canDeleteTask(access.role, actorId, task)) throw new ServiceError(403, "Forbidden");

  await prisma.$transaction(async (tx) => {
    const deleted = await tx.task.deleteMany({ where: { id: taskId } });
    if (deleted.count === 0) return;
    await recordActivity(
      tx,
      {
        organizationId: task.organizationId,
        workspaceId: task.workspaceId,
        jobId: task.jobId,
        entityType: "task",
        entityId: taskId,
        actorId,
      },
      [{ type: "task.deleted", payload: { title: task.title } }],
    );
  });
}
