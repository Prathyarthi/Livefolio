import { after } from "next/server";
import type { Prisma } from "@/db/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ServiceError } from "@/lib/service-error";
import { ORG_BILLING_SELECT, orgPlanTier } from "@/lib/org-entitlements";
import { parseConfig } from "@/features/agents/lib/agent";
import { assertPlanHasRoom, assertPlanIncludes } from "@/features/organization/server/plan";

const DAY_MS = 24 * 60 * 60_000;

/**
 * Queues one run. People and workflows both start agents here, so the same
 * checks and limits apply. The caller checks that `startedById` may do this.
 */
export async function queueAgentRun(input: {
  organizationId: string;
  agentId: string;
  workspaceId: string;
  jobId: string | null;
  applicationId?: string | null;
  startedById: string;
  /** The workflow step that starts it. The same step never starts it twice. */
  workflowKey?: string;
}): Promise<string> {
  const { organizationId, agentId, workspaceId, jobId, startedById, workflowKey } = input;
  const agent = await prisma.agent.findFirst({
    where: {
      id: agentId,
      organizationId,
      enabled: true,
      OR: [{ workspaceId: null }, { workspaceId }],
    },
    select: { name: true, config: true, organization: { select: ORG_BILLING_SELECT } },
  });
  const config = parseConfig(agent?.config);
  if (!agent || !config) throw new ServiceError(409, "This agent isn't available here anymore");
  if ((config.target === "job") !== (jobId !== null)) {
    throw new ServiceError(
      400,
      config.target === "job" ? "Choose a job for this agent" : "This agent looks at a workspace",
    );
  }
  if (!process.env.OPENROUTER_API_KEY) {
    throw new ServiceError(409, "AI isn't set up on this server yet");
  }
  const plan = { slug: agent.organization.slug, tier: orgPlanTier(agent.organization) };
  assertPlanIncludes(plan, "agents");
  const today = await prisma.agentRun.count({
    where: { organizationId, createdAt: { gte: new Date(Date.now() - DAY_MS) } },
  });
  assertPlanHasRoom(plan, "agent_runs", today);
  await prisma.agentRun.createMany({
    data: [
      {
        organizationId,
        agentId,
        workspaceId,
        jobId,
        applicationId: input.applicationId ?? null,
        config: config as Prisma.InputJsonValue,
        trigger: workflowKey ? "workflow" : "manual",
        triggerKey: workflowKey ?? null,
        startedById,
      },
    ],
    skipDuplicates: true,
  });
  runAgentsSoon();
  return agent.name;
}

/** Works through the queue once the current response has been sent. */
export function runAgentsSoon() {
  try {
    after(async () => {
      const { runQueuedAgents } = await import("@/features/agents/server/engine");
      await runQueuedAgents();
    });
  } catch {
    // Not inside a request, such as in a script. Opening the agent or the job picks it up.
  }
}
