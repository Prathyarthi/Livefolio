import type { Prisma } from "@/db/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/notifications";
import { generateOpenRouterText } from "@/lib/openrouter";
import { ServiceError, toErrorResponse } from "@/lib/service-error";
import { parseConfig, parseOutput, systemPrompt } from "@/features/agents/lib/agent";
import { loadRecords } from "@/features/agents/server/records";
import { requireWorkspaceJobManager } from "@/features/organization/lib/org-access";
import { agentsPath, jobPath } from "@/features/organization/lib/paths";
import { usersWithWorkspaceAccess } from "@/features/organization/server/people";

const LOCK_MS = 5 * 60_000;
const MODEL_TIMEOUT_MS = 2 * 60_000;
const MAX_ATTEMPTS = 3;

const RUN_SELECT = {
  id: true,
  organizationId: true,
  workspaceId: true,
  jobId: true,
  applicationId: true,
  agentId: true,
  config: true,
  trigger: true,
  startedById: true,
  attempts: true,
  lockedUntil: true,
  agent: { select: { name: true } },
  organization: { select: { slug: true } },
  job: { select: { recruiterId: true } },
} satisfies Prisma.AgentRunSelect;
type Run = Prisma.AgentRunGetPayload<{ select: typeof RUN_SELECT }>;

/**
 * Works through the queue. Several of these can run at once: each run is
 * claimed first, and a claim that is never released expires.
 */
export async function runQueuedAgents(budgetMs = 60_000) {
  const until = Date.now() + budgetMs;
  while (Date.now() < until) {
    const run = await claimNext();
    if (!run) break;
    await carryOut(run);
  }
}

async function claimNext(): Promise<Run | null> {
  for (let tries = 0; tries < 10; tries += 1) {
    const now = new Date();
    const free = {
      status: "queued",
      OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }],
    };
    const next = await prisma.agentRun.findFirst({
      where: free,
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    if (!next) return null;
    const { count } = await prisma.agentRun.updateMany({
      where: { id: next.id, ...free },
      data: { lockedUntil: new Date(now.getTime() + LOCK_MS), attempts: { increment: 1 } },
    });
    if (count === 1) {
      return prisma.agentRun.findUnique({ where: { id: next.id }, select: RUN_SELECT });
    }
  }
  return null;
}

async function carryOut(run: Run) {
  // Matches nothing once the claim expired and someone else took over.
  const mine = { id: run.id, status: "queued", lockedUntil: run.lockedUntil };
  try {
    // Only possible when the process died in the middle of it every time.
    if (run.attempts > MAX_ATTEMPTS) throw new ServiceError(409, "This run never finished");
    const { records, result, suggestions } = await think(run);
    const saved = await prisma.$transaction(async (tx) => {
      const { count } = await tx.agentRun.updateMany({
        where: mine,
        data: { status: "done", records, result, lockedUntil: null, finishedAt: new Date() },
      });
      if (count === 0) return false;
      await tx.agentSuggestion.createMany({
        data: suggestions.map((payload, sortOrder) => ({
          agentId: run.agentId,
          runId: run.id,
          payload,
          sortOrder,
        })),
      });
      return true;
    });
    if (saved && run.trigger === "workflow" && suggestions.length > 0) {
      await tellSomeone(run, suggestions.length);
    }
  } catch (error) {
    const refusal = toErrorResponse(error);
    if (!refusal) {
      console.error("[agents] run failed", { runId: run.id, attempt: run.attempts, error });
      if (run.attempts < MAX_ATTEMPTS) {
        await prisma.agentRun.updateMany({ where: mine, data: { lockedUntil: null } });
        return;
      }
    }
    await prisma.agentRun.updateMany({
      where: mine,
      data: {
        status: "failed",
        error: refusal?.body.error ?? "The AI didn't give a usable answer. Try again.",
        lockedUntil: null,
        finishedAt: new Date(),
      },
    });
  }
}

/** Reads the records, asks the model and checks its answer. Changes nothing. */
async function think(run: Run) {
  const config = parseConfig(run.config);
  if (!config) throw new ServiceError(400, "This agent can't be read. Save it again.");
  const allowed =
    run.startedById &&
    (await requireWorkspaceJobManager(run.organizationId, run.workspaceId, run.startedById));
  if (!allowed) {
    throw new ServiceError(403, "Whoever started this can no longer manage jobs in this workspace");
  }
  const { records, data, jobIds, jobText } = await loadRecords(run, config.reads);
  const text = await withTimeout(
    generateOpenRouterText({
      messages: [
        { role: "system", content: systemPrompt(config) },
        { role: "user", content: `Records, as JSON:\n${JSON.stringify(data)}` },
      ],
      temperature: 0.2,
    }),
  );
  const output = parseOutput(text, config, { jobIds, jobText });
  if (!output) throw new Error("The model's answer wasn't usable");
  return { records, ...output };
}

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("The model took too long")), MODEL_TIMEOUT_MS);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/** Nobody is watching a run a workflow started, so point the recruiter to it. */
async function tellSomeone(run: Run, count: number) {
  const recruiterId = run.job?.recruiterId;
  const canOpen = recruiterId
    ? await usersWithWorkspaceAccess(run.organizationId, run.workspaceId, [recruiterId])
    : null;
  const userId = recruiterId && canOpen?.has(recruiterId) ? recruiterId : run.startedById;
  if (!userId) return;
  await notify({
    userId,
    type: "agent.suggestions",
    title: `${run.agent.name} has ${count} ${count === 1 ? "suggestion" : "suggestions"} for you`,
    href: run.jobId
      ? jobPath(run.organization.slug, run.jobId, "agents")
      : agentsPath(run.organization.slug, run.agentId),
  });
}
