import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/email";
import { workflowEmailHtml } from "@/lib/email-templates";
import { notify } from "@/lib/notifications";
import { absoluteUrl } from "@/lib/seo";
import { toErrorResponse, ServiceError } from "@/lib/service-error";
import { stripRichTextToPlain } from "@/lib/rich-text";
import type { WorkflowSource } from "@/features/activity/server/record";
import { queueAgentRun } from "@/features/agents/server/start";
import { slackText } from "@/features/integrations/lib/integrations";
import { sendFromWorkflow } from "@/features/integrations/server/integration-service";
import { parseJobFieldDefs } from "@/features/jobs/lib/job-fields";
import { updateJob } from "@/features/jobs/server/job-service";
import { requireWorkspaceJobManager } from "@/features/organization/lib/org-access";
import { jobPath } from "@/features/organization/lib/paths";
import { usersWithWorkspaceAccess } from "@/features/organization/server/people";
import { createTask } from "@/features/tasks/server/task-service";
import {
  CANDIDATE,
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
  organization: { select: { id: true, slug: true, name: true } },
  application: {
    select: { id: true, user: { select: { id: true, name: true, email: true } } },
  },
} satisfies Prisma.WorkflowRunSelect;
type Run = Prisma.WorkflowRunGetPayload<{ select: typeof RUN_SELECT }>;

const RUN_JOB_SELECT = {
  ...CONDITION_SELECT,
  title: true,
  status: true,
  location: true,
  workspaceId: true,
  stage: { select: { name: true } },
  recruiter: { select: { email: true } },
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
      status: "queued",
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

async function advance(run: Run) {
  const log = (Array.isArray(run.log) ? run.log : []) as RunLogEntry[];
  let index = run.stepIndex;
  let attempts = run.attempts;

  /** False when the run was cancelled meanwhile. Then it isn't ours anymore. */
  const save = async (data: Prisma.WorkflowRunUpdateManyMutationInput) => {
    const { count } = await prisma.workflowRun.updateMany({
      where: { id: run.id, lockedUntil: run.lockedUntil, status: "queued" },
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
      const text = await runStep(run, steps[index], index);
      log.push({ step: index, text, at: new Date().toISOString() });
      index += 1;
      attempts = 0;
      if (!(await save({ stepIndex: index, attempts, log }))) return;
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

/** Carries out one step, and returns what to put in the log. */
async function runStep(run: Run, step: WorkflowStep, index: number): Promise<string> {
  const job = await prisma.job.findUnique({ where: { id: run.jobId }, select: RUN_JOB_SELECT });
  if (!job) throw new ServiceError(404, "The job was deleted");
  const fields = parseJobFieldDefs(job.workspace.customJobFields);
  if (step.when && !matchesCondition(job, step.when, fields)) {
    return "Skipped, because its condition didn't match";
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
    case "move": {
      const name = await stageName(step.stageId);
      if (job.stageId === step.stageId) {
        return `The job was already in ${name}`;
      }
      await move(step.stageId);
      return `Moved the job to ${name}`;
    }
    case "priority":
      await updateJob({
        jobId: job.id,
        actorId: ownerId,
        workflow,
        changes: { priority: step.priority },
      });
      return "Set the priority";
    case "assign": {
      const key = step.role === "recruiter" ? "recruiterId" : "hiringManagerId";
      await updateJob({
        jobId: job.id,
        actorId: ownerId,
        workflow,
        changes: { [key]: step.userId },
      });
      return step.role === "recruiter" ? "Assigned the recruiter" : "Assigned the hiring manager";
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
      return `Added the task “${step.title}”${assignee ? ` for ${assignee.name}` : ""}`;
    }
    case "notify": {
      const to = await resolvePerson(run, job, step.to);
      if (!to) return "Nobody to notify, because nobody is assigned";
      await notify({
        userId: to.id,
        type: "workflow.message",
        title: step.message,
        body: stripRichTextToPlain(job.title),
        href: jobPath(run.organization.slug, job.id),
      });
      return `Notified ${to.name}`;
    }
    case "email":
      return emailSomeone(run, job, step, index);
    case "slack": {
      const { candidate, ...about } = contextOf(run, job);
      const name = await sendFromWorkflow({
        ...target(run, job, index),
        kind: "slack",
        integrationId: step.integrationId,
        payload: { text: slackText({ message: step.message, job: about.job, candidate }) },
      });
      return `Posted in ${name}`;
    }
    case "webhook": {
      const { candidate, job: about, company } = contextOf(run, job);
      const name = await sendFromWorkflow({
        ...target(run, job, index),
        kind: "webhook",
        integrationId: step.integrationId,
        payload: {
          sentAt: new Date().toISOString(),
          workflow: run.workflow.name,
          company: { name: company, slug: run.organization.slug },
          job: {
            ...about,
            id: job.id,
            status: job.status,
            stage: job.stage?.name ?? null,
            department: job.department,
            location: job.location,
            priority: job.priority,
          },
          candidate,
        },
      });
      return `Sent to ${name}`;
    }
    case "agent": {
      const name = await queueAgentRun({
        organizationId: run.organizationId,
        agentId: step.agentId,
        workspaceId: job.workspaceId,
        jobId: job.id,
        applicationId: run.application?.id,
        startedById: ownerId,
        workflowKey: `${run.id}-${index}`,
      });
      return `Started ${name}`;
    }
  }
}

const target = (run: Run, job: RunJob, index: number) => ({
  organizationId: run.organizationId,
  workspaceId: job.workspaceId,
  // Stays the same when a step is tried again, so a receiver can spot repeats.
  deliveryId: `${run.id}-${index}`,
});

/** What messages outside Livefolio say about the job and whoever applied. */
function contextOf(run: Run, job: RunJob) {
  const { slug } = run.organization;
  const { application } = run;
  return {
    company: stripRichTextToPlain(run.organization.name),
    job: { title: stripRichTextToPlain(job.title), url: absoluteUrl(jobPath(slug, job.id)) },
    candidate: application && {
      name: application.user.name,
      email: application.user.email,
      url: absoluteUrl(jobPath(slug, job.id, "applicants", application.id)),
    },
  };
}

async function emailSomeone(
  run: Run,
  job: RunJob,
  step: Extract<WorkflowStep, { type: "email" }>,
  index: number,
): Promise<string> {
  const toCandidate = step.to === CANDIDATE;
  const person = toCandidate ? run.application?.user : await resolvePerson(run, job, step.to);
  if (!person) return "Nobody to email, because nobody is assigned";
  const user = await prisma.user.findUnique({
    where: { id: person.id },
    select: { email: true },
  });
  if (!user?.email) return `${person.name} has no email address`;

  const { company, job: about } = contextOf(run, job);
  const { id, error } = await sendEmail({
    to: user.email,
    subject: step.subject,
    html: workflowEmailHtml({
      subject: step.subject,
      message: step.message,
      organizationName: company,
      jobTitle: about.title,
      jobUrl: toCandidate ? null : about.url,
    }),
    // A candidate's answer goes to the job's recruiter.
    replyTo: (toCandidate && job.recruiter?.email) || undefined,
    tags: [{ name: "type", value: "workflow" }],
    idempotencyKey: `workflow-${run.id}-${index}`,
  });
  await prisma.emailSendLog.create({
    data: {
      userId: person.id,
      toEmail: user.email,
      type: "workflow",
      resendId: id,
      status: error ? "failed" : "sent",
      error,
    },
  });
  if (error) {
    console.error("[workflows] email failed", { runId: run.id, step: index, error });
    throw new ServiceError(409, `The email to ${person.name} couldn't be sent`);
  }
  return `Emailed ${person.name}`;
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
