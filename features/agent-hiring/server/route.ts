import Elysia, { t } from "elysia";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { generateOpenRouterText } from "@/lib/openrouter";
import { canUseTalentSearch } from "@/lib/hiring-plans";
import { ORG_BILLING_SELECT, orgPlanTier } from "@/lib/org-entitlements";
import { getPortfolioPublicUrl } from "@/lib/domain";
import {
  portfolioSiteTrackingUrl,
  siteLeadsSnapshot,
} from "@/features/connected-portfolio/lib/primary";
import { sendEmail } from "@/lib/email";
import {
  requireWorkspaceAccess,
  requireWorkspaceJobManager,
} from "@/features/organization/lib/org-access";
import {
  applicationSnapshotInclude,
  portfolioToSnapshot,
} from "@/features/applications/lib/snapshot";
import { proofKindsOf } from "@/features/search/lib/proof";
import { RANKING_VERSION, rankCandidate } from "@/features/search/lib/rank";
import { compareRankKeys } from "@/features/search/lib/rank-order";
import {
  buildCandidateSkillsText,
  buildJobEmbeddingText,
  computeSemanticTermScoresBatch,
} from "@/features/search/lib/embeddings";
import {
  ensureJobEmbedding,
  ensureOpenToWorkPortfolioEmbeddings,
  querySimilarOpenToWorkPortfolios,
} from "@/features/search/server/vector-store";
import { talentKeywordWhere } from "@/features/talent/lib/search";
import { refreshJobSearchProfile } from "@/features/jobs/lib/extract-search-profile";
import { BRIEF_MAX, draftJobFromBrief } from "@/features/agent-hiring/lib/brief";
import {
  SHORTLIST_SIZE,
  type PoolCandidate,
} from "@/features/agent-hiring/lib/shortlist";

const TALENT_CAP = 300;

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
      const jobProfile = await refreshJobSearchProfile(job.id);

      const talentAllowed = canUseTalentSearch(orgPlanTier(org));
      let sourced: PoolCandidate[] = [];
      const terms = jobProfile
        ? Array.from(
            new Set([
              ...jobProfile.mustHaves,
              ...jobProfile.niceToHaves,
              ...jobProfile.domains,
            ]),
          )
        : [];
      if (talentAllowed && (terms.length > 0 || job.description.trim().length > 0)) {
        const [keywordWhere, jobVector] = await Promise.all([
          terms.length > 0 ? talentKeywordWhere(terms, true) : Promise.resolve(null),
          ensureJobEmbedding(
            job.id,
            buildJobEmbeddingText({
              title: job.title,
              description: job.description,
              searchProfile: jobProfile,
            }),
          ),
          ensureOpenToWorkPortfolioEmbeddings(48),
        ]);

        const vectorSims = jobVector
          ? await querySimilarOpenToWorkPortfolios(jobVector, 60, 0.3)
          : new Map<string, number>();
        const vectorIds = [...vectorSims.keys()];

        const recallClauses = [
          ...(keywordWhere ? [keywordWhere] : []),
          ...(vectorIds.length > 0 ? [{ id: { in: vectorIds } }] : []),
        ];

        const rows =
          recallClauses.length > 0
            ? await prisma.portfolio.findMany({
                where: {
                  AND: [
                    {
                      openToWork: true,
                      isPublished: true,
                      slug: { not: null },
                      resumeReviewStatus: { not: "pending" },
                    },
                    recallClauses.length === 1
                      ? recallClauses[0]!
                      : { OR: recallClauses },
                  ],
                },
                include: { ...applicationSnapshotInclude, user: { select: { name: true } } },
                orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
                take: TALENT_CAP,
              })
            : [];
        const skillTerms = jobProfile
          ? [
              ...jobProfile.mustHaves,
              ...jobProfile.niceToHaves,
              ...jobProfile.domains,
              ...(jobProfile.education ? [jobProfile.education] : []),
            ]
          : [];
        const termScores =
          skillTerms.length > 0
            ? await computeSemanticTermScoresBatch(
                skillTerms,
                rows.map((row) => ({
                  id: row.id,
                  skillsText: buildCandidateSkillsText(portfolioToSnapshot(row)),
                })),
              )
            : new Map<string, Record<string, number>>();

        sourced = rows
          .map((row) => {
            const snapshot = portfolioToSnapshot(row);
            const rank = rankCandidate(snapshot, {
              jobProfile,
              extras: {
                name: row.user.name,
                freshnessAt: row.updatedAt,
                semanticSimilarity: vectorSims.get(row.id) ?? null,
                semanticTermScores: termScores?.get(row.id) ?? null,
              },
            });
            const candidate: PoolCandidate = {
              userId: row.userId,
              name: row.user.name,
              headline: snapshot.profile.headline || snapshot.profile.title,
              avatarUrl: row.avatarUrl,
              livefolioUrl: getPortfolioPublicUrl(row.slug!),
              portfolioSiteUrl: siteLeadsSnapshot(snapshot.connectedPortfolio)
                ? portfolioSiteTrackingUrl(row.slug!)
                : null,
              score: rank.score,
              reasons: rank.reasons,
              proof: proofKindsOf(snapshot),
              ref: row.slug!,
            };
            // Sourced people have no applied time; profile created time stands in for it.
            const order = {
              scoreFine: rank.scoreFine,
              proof: rank.proven,
              skill: rank.overlap,
              at: row.createdAt,
              id: row.id,
            };
            return { candidate, order };
          })
          .filter(({ candidate }) =>
            candidate.reasons.some((reason) => /^(Must-have|Matches|Domain):/.test(reason)),
          )
          .sort((a, b) => compareRankKeys(a.order, b.order))
          .slice(0, SHORTLIST_SIZE)
          .map(({ candidate }) => candidate);
      }

      return {
        job: { id: job.id, title: job.title },
        rankingVersion: RANKING_VERSION,
        talentSearch: talentAllowed,
        pools: { applicants: 0, sourced: sourced.length },
        candidates: sourced.map((c) => ({ ...c, source: "sourced" as const, label: "Sourced" as const })),
      };
    },
    { body: t.Object({ jobId: t.String({ minLength: 1, maxLength: 64 }) }) },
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

