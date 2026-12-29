import Elysia, { t } from "elysia";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { generateOpenRouterText } from "@/lib/openrouter";
import { canUseTalentSearch } from "@/lib/hiring-plans";
import { ORG_BILLING_SELECT, orgPlanTier } from "@/lib/org-entitlements";
import { sendEmail } from "@/lib/email";
import {
  requireWorkspaceAccess,
  requireWorkspaceJobManager,
} from "@/features/organization/lib/org-access";
import { BRIEF_MAX, draftJobFromBrief } from "@/features/agent-hiring/lib/brief";
import { buildAgentShortlist } from "@/features/agent-hiring/server/rank-shortlist";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function agentLlmConfigured(): boolean {
  return Boolean(process.env.OPENROUTER_API_KEY);
}

async function loadOrgWorkspace(
  request: Request,
  orgSlug: string,
  workspaceId: string,
  mode: "view" | "manage",
) {
  const session = await getSession(request);
  if (!session) return { error: { status: 401, body: { error: "Unauthorized" } } } as const;
  const org = await prisma.organization.findUnique({
    where: { slug: orgSlug },
    select: { ...ORG_BILLING_SELECT, name: true },
  });
  if (!org) return { error: { status: 404, body: { error: "Organization not found" } } } as const;
  const access =
    mode === "manage"
      ? await requireWorkspaceJobManager(org.id, workspaceId, session.userId)
      : await requireWorkspaceAccess(org.id, workspaceId, session.userId);
  if (!access) return { error: { status: 403, body: { error: "Forbidden" } } } as const;
  return { session, org, workspace: access.workspace } as const;
}

export const agentHiring = new Elysia({ prefix: "/agent-hiring" })
  .get("/config", () => ({ llmConfigured: agentLlmConfigured() }))

  // 1. Brief → draft job (nothing is saved; approval goes through POST /api/jobs/org/:orgSlug).
  .post(
    "/org/:orgSlug/workspace/:workspaceId/draft",
    async (ctx) => {
      const ctxData = await loadOrgWorkspace(
        ctx.request,
        ctx.params.orgSlug,
        ctx.params.workspaceId,
        "manage",
      );
      if ("error" in ctxData && ctxData.error) {
        ctx.set.status = ctxData.error.status;
        return ctxData.error.body;
      }
      if (!agentLlmConfigured()) {
        ctx.set.status = 503;
        return { error: "The hiring agent is not configured.", notConfigured: true };
      }
      const result = await draftJobFromBrief(ctx.body.brief, ({ system, user }) =>
        generateOpenRouterText({
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          temperature: 0.2,
        }),
      );
      if (!result.ok) {
        ctx.set.status = result.status;
        return { error: result.error };
      }
      return { draft: result.draft };
    },
    { body: t.Object({ brief: t.String({ maxLength: BRIEF_MAX }) }) },
  )

  // 2. Rank people who opted in to be found against this job. Other jobs' applicants are not a pool.
  .post(
    "/org/:orgSlug/workspace/:workspaceId/shortlist",
    async (ctx) => {
      const ctxData = await loadOrgWorkspace(
        ctx.request,
        ctx.params.orgSlug,
        ctx.params.workspaceId,
        "view",
      );
      if ("error" in ctxData && ctxData.error) {
        ctx.set.status = ctxData.error.status;
        return ctxData.error.body;
      }
      const { org, workspace } = ctxData;
      const job = await prisma.job.findFirst({
        where: { id: ctx.body.jobId, organizationId: org.id, workspaceId: workspace.id },
        select: { id: true, title: true, description: true },
      });
      if (!job) {
        ctx.set.status = 404;
        return { error: "Job not found in this workspace" };
      }
      try {
        return await buildAgentShortlist({
          job,
          org,
          includeReferences: ctx.body.includeReferences === true,
        });
      } catch {
        ctx.set.status = 502;
        return { error: "The agent could not rank people for this job. Try again." };
      }
    },
    {
      body: t.Object({
        jobId: t.String({ minLength: 1, maxLength: 64 }),
        includeReferences: t.Optional(t.Boolean()),
      }),
    },
  )

  // 3. Manager-approved send. One candidate per call; nothing is sent automatically.
  .post(
    "/org/:orgSlug/workspace/:workspaceId/send",
    async (ctx) => {
      const ctxData = await loadOrgWorkspace(
        ctx.request,
        ctx.params.orgSlug,
        ctx.params.workspaceId,
        "manage",
      );
      if ("error" in ctxData && ctxData.error) {
        ctx.set.status = ctxData.error.status;
        return ctxData.error.body;
      }
      const { org, workspace, session } = ctxData;
      const job = await prisma.job.findFirst({
        where: { id: ctx.body.jobId, organizationId: org.id, workspaceId: workspace.id },
        select: { id: true, status: true },
      });
      if (!job) {
        ctx.set.status = 404;
        return { error: "Job not found in this workspace" };
      }
      if (job.status !== "published") {
        ctx.set.status = 400;
        return { error: "Publish the job before inviting candidates, so the link works." };
      }

      let to: string | null = null;
      if (ctx.body.source === "applicant") {
        const app = await prisma.application.findFirst({
          where: {
            id: ctx.body.ref,
            jobId: job.id,
            job: { organizationId: org.id, workspaceId: workspace.id },
          },
          select: { user: { select: { email: true } } },
        });
        to = app?.user.email ?? null;
      } else {
        if (!canUseTalentSearch(orgPlanTier(org))) {
          ctx.set.status = 403;
          return { error: "Sourcing is on Pro and above." };
        }
        const portfolio = await prisma.portfolio.findFirst({
          where: {
            slug: ctx.body.ref,
            openToWork: true,
            isPublished: true,
            resumeReviewStatus: { not: "pending" },
          },
          select: { contactEmail: true, user: { select: { email: true } } },
        });
        to = portfolio ? portfolio.contactEmail || portfolio.user.email : null;
      }
      if (!to) {
        ctx.set.status = 404;
        return { error: "Candidate not found" };
      }

      const sender = await prisma.user.findUnique({
        where: { id: session.userId },
        select: { name: true },
      });
      const html = `<div style="font-family:sans-serif;white-space:pre-wrap;line-height:1.5">${escapeHtml(ctx.body.body)}</div><p style="color:#888;font-size:12px">Sent by ${escapeHtml(sender?.name ?? "a recruiter")} at ${escapeHtml(org.name)} via Livefolio.</p>`;
      const result = await sendEmail({
        to,
        subject: ctx.body.subject,
        html,
        tags: [{ name: "type", value: "agent_invite" }],
        idempotencyKey: `agent-invite:${job.id}:${ctx.body.source}:${ctx.body.ref}`,
      });
      if (result.error) {
        ctx.set.status = 502;
        return { error: "Could not send the email. Copy the draft and send it yourself." };
      }
      return { ok: true };
    },
    {
      body: t.Object({
        jobId: t.String({ minLength: 1, maxLength: 64 }),
        source: t.Union([t.Literal("applicant"), t.Literal("sourced")]),
        ref: t.String({ minLength: 1, maxLength: 200 }),
        subject: t.String({ minLength: 1, maxLength: 200 }),
        body: t.String({ minLength: 1, maxLength: 5000 }),
      }),
    },
  );