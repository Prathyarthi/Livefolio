import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/notifications";
import { toErrorResponse, ServiceError } from "@/lib/service-error";
import { stripRichTextToPlain } from "@/lib/rich-text";
import { recordActivity, type WorkflowSource } from "@/features/activity/server/record";
import { parseJobFieldDefs } from "@/features/jobs/lib/job-fields";
import { updateJob } from "@/features/jobs/server/job-service";
import { requireWorkspaceJobManager } from "@/features/organization/lib/org-access";
import { jobPath } from "@/features/organization/lib/paths";
import { usersWithWorkspaceAccess } from "@/features/organization/server/people";
import { createTask } from "@/features/tasks/server/task-service";
import {
  ACTIVE_RUN_STATUSES,
  matchesCondition,
  parseDefinition,
  type RunLogEntry,
  type WorkflowStep,
} from "@/features/workflows/lib/definition";
import { CONDITION_SELECT } from "@/features/workflows/server/start";
import type { Prisma } from "@/db/generated/prisma/client";

const LOCK_MS = 5 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const MAX_ATTEMPTS = 3;

const RUN_SELECT = {
  id: true,
  organizationId: true,
  jobId: true,
  definition: true,
  stepIndex: true,
  log: true,
  attempts: true,
  depth: true,
  lockedUntil: true,
  workflow: { select: { name: true, ownerId: true } },
  organization: { select: { id: true, slug: true } },
} satisfies Prisma.WorkflowRunSelect;
type Run = Prisma.WorkflowRunGetPayload<{ select: typeof RUN_SELECT }>;

const RUN_JOB_SELECT = {
  ...CONDITION_SELECT,
  title: true,
  workspaceId: true,
} satisfies Prisma.JobSelect;
type RunJob = Prisma.JobGetPayload<{ select: typeof RUN_JOB_SELECT }>;

/**
 * Works through everything that is due. Several of these can run at once: each
 * run is claimed first, and a claim that is never released expires.
 */
export async function runDueWorkflows(budgetMs = 60_000) {
  const until = Date.now() + budgetMs;
  let handled = 0;
  while (Date.now() < until) {
    const run = await claimNext();
    if (!run) break;
    await advance(run);
    handled += 1;
  }
  return handled;
}

async function claimNext(): Promise<Run | null> {
  for (let tries = 0; tries < 10; tries += 1) {
    const now = new Date();
    const due = {
      status: { in: ACTIVE_RUN_STATUSES },
      runAt: { lte: now },
      OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }],
    };
    const next = await prisma.workflowRun.findFirst({
      where: due,
      orderBy: { runAt: "asc" },
      select: { id: true },
    });
    if (!next) return null;
    const lockedUntil = new Date(now.getTime() + LOCK_MS);
    const { count } = await prisma.workflowRun.updateMany({
      where: { id: next.id, ...due },
      data: { lockedUntil, attempts: { increment: 1 } },
    });
    if (count === 1) {
      return prisma.workflowRun.findUnique({ where: { id: next.id }, select: RUN_SELECT });
    }
  }
  return null;
}

/** What a step leads to. `text` goes in the log. */
type Outcome =
  | { next: "continue"; text: string }
  | { next: "wait"; text: string; runAt: Date }
  | { next: "pause" }
  | { next: "reject"; text: string };

async function advance(run: Run) {
  const log = (Array.isArray(run.log) ? run.log : []) as RunLogEntry[];
  let index = run.stepIndex;
  let attempts = run.attempts;

  /** False when the run was cancelled or answered meanwhile. Then it isn't ours anymore. */
  const save = async (data: Prisma.WorkflowRunUpdateManyMutationInput) => {
    const { count } = await prisma.workflowRun.updateMany({
      where: { id: run.id, lockedUntil: run.lockedUntil, status: { in: ACTIVE_RUN_STATUSES } },
      data,
    });
    return count === 1;
  };
  const finished = () => ({ runAt: null, lockedUntil: null, finishedAt: new Date() });

  try {
    // Only possible when the process died in the middle of this step every time.
    if (attempts > MAX_ATTEMPTS) throw new ServiceError(409, "This step never finished");
    const steps = parseDefinition(run.definition)?.steps;
    if (!steps) throw new ServiceError(400, "This workflow can't be read. Save it again.");

    while (index < steps.length) {
      const outcome = await runStep(run, steps[index], index);
      if (outcome.next === "pause") return;
      log.push({ step: index, text: outcome.text, at: new Date().toISOString() });
      if (outcome.next === "reject") {
        await save({ ...finished(), status: "rejected", log });
        return;
      }
      index += 1;
      attempts = 0;
      const progress = { status: "queued", stepIndex: index, attempts, log };
      if (outcome.next === "wait" && index < steps.length) {
        await save({ ...progress, runAt: outcome.runAt, lockedUntil: null });
        return;
      }
      if (!(await save(progress))) return;
    }
    await save({ ...finished(), status: "done" });
  } catch (error) {
    const refusal = toErrorResponse(error);
    if (!refusal) {
      console.error("[workflows] step failed", { runId: run.id, step: index, error });
      if (attempts < MAX_ATTEMPTS) {
        const runAt = new Date(Date.now() + Math.max(attempts, 1) * 60_000);
        await save({ attempts: Math.max(attempts, 1), runAt, lockedUntil: null });
        return;
      }
    }
    const reason = refusal?.body.error ?? "Something went wrong on our side.";
    const failed = await save({ ...finished(), status: "failed", error: reason, log });
    if (failed && run.workflow.ownerId) {
      void notify({
        userId: run.workflow.ownerId,
        type: "workflow.message",
        title: `${run.workflow.name} stopped: ${reason}`,
        href: jobPath(run.organization.slug, run.jobId, "workflows"),
      });
    }
  }
}

async function runStep(run: Run, step: WorkflowStep, index: number): Promise<Outcome> {
  const job = await prisma.job.findUnique({ where: { id: run.jobId }, select: RUN_JOB_SELECT });
  if (!job) throw new ServiceError(404, "The job was deleted");
  const fields = parseJobFieldDefs(job.workspace.customJobFields);
  if (step.when && !matchesCondition(job, step.when, fields)) {
    return { next: "continue", text: "Skipped, because its condition didn't match" };
  }

  // Everything below happens with the rights of whoever set the workflow up.
  const ownerId = run.workflow.ownerId;
  const allowed =
    ownerId && (await requireWorkspaceJobManager(run.organizationId, job.workspaceId, ownerId));
  if (!ownerId || !allowed) {
    throw new ServiceError(
      403,
      "Whoever set this workflow up can no longer manage this job. An owner or admin needs to save it again.",
    );
  }
  const workflow: WorkflowSource = {
    runId: run.id,
    name: run.workflow.name,
    depth: run.depth,
  };
  const move = (stageId: string) =>
    updateJob({ jobId: job.id, actorId: ownerId, workflow, changes: { stageId } });
  const stageName = async (stageId: string) =>
    (await prisma.jobStage.findUnique({ where: { id: stageId }, select: { name: true } }))?.name ??
    "a deleted stage";

  switch (step.type) {
    case "approval": {
      const asked = await prisma.workflowApproval.findUnique({
        where: { runId_stepIndex: { runId: run.id, stepIndex: index } },
        select: { status: true, approverId: true, decidedBy: { select: { name: true } } },
      });
      if (!asked) return requestApproval(run, job, step, index, workflow);
      const who = asked.decidedBy?.name ?? "Someone who left";
      if (asked.status === "approved") return { next: "continue", text: `${who} approved` };
      if (asked.status === "rejected") {
        if (step.rejectStageId && step.rejectStageId !== job.stageId) {
          await move(step.rejectStageId);
          return {
            next: "reject",
            text: `${who} rejected it, and the job moved to ${await stageName(step.rejectStageId)}`,
          };
        }
        return { next: "reject", text: `${who} rejected it` };
      }
      return remindApprover(run, job, asked.approverId);
    }
    case "move": {
      const name = await stageName(step.stageId);
      if (job.stageId === step.stageId) {
        return { next: "continue", text: `The job was already in ${name}` };
      }
      await move(step.stageId);
      return { next: "continue", text: `Moved the job to ${name}` };
    }
    case "priority":
      await updateJob({
        jobId: job.id,
        actorId: ownerId,
        workflow,
        changes: { priority: step.priority },
      });
      return { next: "continue", text: "Set the priority" };
    case "assign": {
      const key = step.role === "recruiter" ? "recruiterId" : "hiringManagerId";
      await updateJob({
        jobId: job.id,
        actorId: ownerId,
        workflow,
        changes: { [key]: step.userId },
      });
      return {
        next: "continue",
        text: step.role === "recruiter" ? "Assigned the recruiter" : "Assigned the hiring manager",
      };
    }
    case "task": {
      const assignee = step.assignee ? await resolvePerson(run, job, step.assignee) : null;
      try {
        await createTask({
          id: `${run.id}-${index}`,
          organization: run.organization,
          actorId: ownerId,
          workflow,
          task: {
            jobId: job.id,
            title: step.title,
            assigneeId: assignee?.id ?? null,
            dueDate: step.dueDays
              ? new Date(Date.now() + step.dueDays * DAY_MS).toISOString().slice(0, 10)
              : null,
          },
        });
      } catch (error) {
        // An earlier try got this far before it was interrupted.
        if ((error as { code?: string }).code !== "P2002") throw error;
      }
      return {
        next: "continue",
        text: `Added the task “${step.title}”${assignee ? ` for ${assignee.name}` : ""}`,
      };
    }
    case "notify": {
      const to = await resolvePerson(run, job, step.to);
      if (!to) return { next: "continue", text: "Nobody to notify, because nobody is assigned" };
      await notify({
        userId: to.id,
        type: "workflow.message",
        title: step.message,
        body: stripRichTextToPlain(job.title),
        href: jobPath(run.organization.slug, job.id),
      });
      return { next: "continue", text: `Notified ${to.name}` };
    }
    case "wait":
      return {
        next: "wait",
        text: `Paused for ${step.days} ${step.days === 1 ? "day" : "days"}`,
        runAt: new Date(Date.now() + step.days * DAY_MS),
      };
  }
}

/** Null when nobody has that role on the job, or they can't open it. */
async function resolvePerson(run: Run, job: RunJob, ref: string) {
  const id =
    ref === "recruiter" ? job.recruiterId : ref === "hiring_manager" ? job.hiringManagerId : ref;
  if (!id) return null;
  const people = await usersWithWorkspaceAccess(run.organizationId, job.workspaceId, [id]);
  const name = people.get(id);
  return name === undefined ? null : { id, name };
}

async function requestApproval(
  run: Run,
  job: RunJob,
  step: Extract<WorkflowStep, { type: "approval" }>,
  index: number,
  workflow: WorkflowSource,
): Promise<Outcome> {
  const approver = await resolvePerson(run, job, step.approver);
  if (!approver) {
    const role =
      step.approver === "recruiter"
        ? "This job has no recruiter"
        : step.approver === "hiring_manager"
          ? "This job has no hiring manager"
          : "The approver can't open this job";
    throw new ServiceError(409, `${role}, so nobody can approve it`);
  }
  const dueAt = step.dueDays ? new Date(Date.now() + step.dueDays * DAY_MS) : null;
  const asked = await prisma.$transaction(async (tx) => {
    const { count } = await tx.workflowRun.updateMany({
      where: { id: run.id, lockedUntil: run.lockedUntil, status: { in: ACTIVE_RUN_STATUSES } },
      data: { status: "approval", attempts: 0, runAt: dueAt, lockedUntil: null },
    });
    if (count === 0) return false;
    await tx.workflowApproval.create({
      data: { runId: run.id, stepIndex: index, jobId: job.id, approverId: approver.id, dueAt },
    });
    await recordActivity(
      tx,
      {
        organizationId: run.organizationId,
        workspaceId: job.workspaceId,
        jobId: job.id,
        entityType: "job",
        entityId: job.id,
        actorId: null,
        workflow,
      },
      [{ type: "approval.requested", payload: { approver: approver.name } }],
    );
    return true;
  });
  if (asked) notifyApprover(run, job, approver.id, "needs your approval");
  return { next: "pause" };
}

async function remindApprover(
  run: Run,
  job: RunJob,
  approverId: string | null,
): Promise<Outcome> {
  const { count } = await prisma.workflowRun.updateMany({
    where: { id: run.id, lockedUntil: run.lockedUntil, status: "approval" },
    data: { attempts: 0, runAt: null, lockedUntil: null },
  });
  if (count === 1 && approverId) {
    notifyApprover(run, job, approverId, "is still waiting for your approval");
  }
  return { next: "pause" };
}

function notifyApprover(run: Run, job: RunJob, userId: string, message: string) {
  void notify({
    userId,
    type: "workflow.approval",
    title: `${stripRichTextToPlain(job.title)} ${message}`,
    href: jobPath(run.organization.slug, job.id),
  });
}
