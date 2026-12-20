import Elysia, { t } from "elysia";
import { prisma } from "@/lib/prisma";
import { ensureUserPortfolio } from "@/lib/ensure-portfolio";
import { getSession } from "@/lib/session";
import { enforceAnalyticsMeRateLimit } from "@/lib/analytics-rate-limit";
import { validateConnectedPortfolioUrl } from "@/features/connected-portfolio/lib/url";
import { createVerificationToken } from "@/features/connected-portfolio/lib/verify";
import { summarizeViewerCompanies } from "@/features/connected-portfolio/lib/attribution";
import type {
  ConnectedPortfolioActionResult,
  PortfolioViewersSummary,
} from "@/features/connected-portfolio/lib/types";
import { enforceConnectedPortfolioFetchLimit } from "./rate-limit";
import {
  livefolioHosts,
  markPortfolioEmbeddingStale,
  refreshConnectedPortfolio,
  toOwnerConnectedPortfolio,
  type RefreshOutcome,
} from "./service";
import { startSiteDetailsRead, toOwnerSiteDetails } from "./site-details";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const COMPANY_EVENT_LIMIT = 2000;

const ownerSelect = { id: true, slug: true, connectedPortfolio: true } as const;

async function loadOwnerPortfolio(request: Request, options: { create?: boolean } = {}) {
  const session = await getSession(request);
  if (!session) return { error: "unauthorized" as const };
  let portfolio = await prisma.portfolio.findUnique({
    where: { userId: session.userId },
    select: ownerSelect,
  });
  // Someone whose only portfolio is their own site still gets the profile record it hangs off.
  if (!portfolio && options.create) {
    const created = await ensureUserPortfolio(session.userId);
    portfolio = await prisma.portfolio.findUnique({ where: { id: created.id }, select: ownerSelect });
  }
  if (!portfolio) return { error: "no_portfolio" as const, userId: session.userId };
  return { userId: session.userId, portfolio };
}

function actionResult(
  outcome: RefreshOutcome,
  slug: string | null,
  includeVerification = false,
): ConnectedPortfolioActionResult {
  return {
    connectedPortfolio: toOwnerConnectedPortfolio(outcome.row, slug),
    fetch: outcome.fetch,
    ...(includeVerification
      ? { verification: { found: outcome.proof !== null, method: outcome.proof } }
      : {}),
  };
}

type Denied = { denied: { status: number; body: Record<string, unknown> } };

/** Auth and ownership gate for actions that fetch the site. */
async function gateFetch(request: Request, options: { create?: boolean } = {}) {
  const owner = await loadOwnerPortfolio(request, options);
  if (owner.error === "unauthorized") {
    return { denied: { status: 401, body: { error: "Unauthorized" } } } satisfies Denied;
  }
  if (owner.error === "no_portfolio") {
    return {
      denied: { status: 404, body: { error: "Connect a portfolio first." } },
    } satisfies Denied;
  }
  return { owner, denied: null };
}

async function fetchBudgetDenied(request: Request, userId: string) {
  const retryAfter = await enforceConnectedPortfolioFetchLimit(userId, request);
  if (retryAfter === null) return null;
  return new Response(
    JSON.stringify({
      error: "Too many checks in a short time. Wait a few minutes and try again.",
      retryAfter,
    }),
    {
      status: 429,
      headers: { "Content-Type": "application/json", "Retry-After": String(retryAfter) },
    },
  );
}

export const connectedPortfolio = new Elysia({ prefix: "/connected-portfolio" })
  .onError(({ code, error, request, set }) => {
    if (code === "VALIDATION" || code === "NOT_FOUND" || code === "PARSE") return;
    console.error(
      `[connected-portfolio] ${request.method} ${new URL(request.url).pathname} failed`,
      error,
    );
    set.status = 500;
    return { error: "Something went wrong. Please try again." };
  })

  .get("/", async (ctx) => {
    const owner = await loadOwnerPortfolio(ctx.request);
    if (owner.error === "unauthorized") {
      ctx.set.status = 401;
      return { error: "Unauthorized" };
    }
    if (owner.error === "no_portfolio") return { connectedPortfolio: null };
    const row = owner.portfolio.connectedPortfolio;
    return {
      connectedPortfolio: row ? toOwnerConnectedPortfolio(row, owner.portfolio.slug) : null,
    };
  })

  .put(
    "/",
    async (ctx) => {
      const gate = await gateFetch(ctx.request, { create: true });
      if (gate.denied) {
        ctx.set.status = gate.denied.status;
        return gate.denied.body;
      }
      const { portfolio, userId } = gate.owner;

      const validated = validateConnectedPortfolioUrl(ctx.body.url, livefolioHosts());
      if (!validated.ok) {
        ctx.set.status = 400;
        return { error: validated.error };
      }

      const limited = await fetchBudgetDenied(ctx.request, userId);
      if (limited) return limited;

      const existing = portfolio.connectedPortfolio;
      const sameUrl = existing?.url === validated.url;
      const row = sameUrl
        ? existing
        : await prisma.connectedPortfolio.upsert({
            where: { portfolioId: portfolio.id },
            create: {
              portfolioId: portfolio.id,
              url: validated.url,
              platform: validated.platform,
              verificationToken: createVerificationToken(),
            },
            update: {
              url: validated.url,
              platform: validated.platform,
              title: null,
              description: null,
              previewImageUrl: null,
              faviconUrl: null,
              fetchStatus: "pending",
              fetchError: null,
              lastFetchedAt: null,
              verified: false,
              verifiedAt: null,
              verifiedMethod: null,
            },
          });
      if (!sameUrl && existing) {
        await prisma.siteProfile.deleteMany({ where: { connectedPortfolioId: row.id } });
        await markPortfolioEmbeddingStale(portfolio.id);
      }

      const outcome = await refreshConnectedPortfolio(row, portfolio.slug);
      return actionResult(outcome, portfolio.slug);
    },
    { body: t.Object({ url: t.String({ maxLength: 2048 }) }) },
  )

  .get("/details", async (ctx) => {
    const owner = await loadOwnerPortfolio(ctx.request);
    if (owner.error === "unauthorized") {
      ctx.set.status = 401;
      return { error: "Unauthorized" };
    }
    const site = owner.error ? null : owner.portfolio.connectedPortfolio;
    if (!site) return { details: null };
    const row = await prisma.siteProfile.findUnique({ where: { connectedPortfolioId: site.id } });
    return { details: toOwnerSiteDetails(row) };
  })

  .post("/details/read", async (ctx) => {
    const gate = await gateFetch(ctx.request);
    if (gate.denied) {
      ctx.set.status = gate.denied.status;
      return gate.denied.body;
    }
    const { portfolio, userId } = gate.owner;
    if (!portfolio.connectedPortfolio) {
      ctx.set.status = 404;
      return { error: "Connect a portfolio first." };
    }
    const limited = await fetchBudgetDenied(ctx.request, userId);
    if (limited) return limited;
    const row = await startSiteDetailsRead(portfolio.connectedPortfolio, userId);
    return { details: toOwnerSiteDetails(row) };
  })

  .post("/refresh", async (ctx) => {
    const gate = await gateFetch(ctx.request);
    if (gate.denied) {
      ctx.set.status = gate.denied.status;
      return gate.denied.body;
    }
    const { portfolio, userId } = gate.owner;
    if (!portfolio.connectedPortfolio) {
      ctx.set.status = 404;
      return { error: "Connect a portfolio first." };
    }
    const limited = await fetchBudgetDenied(ctx.request, userId);
    if (limited) return limited;
    const outcome = await refreshConnectedPortfolio(portfolio.connectedPortfolio, portfolio.slug);
    return actionResult(outcome, portfolio.slug);
  })

  .post("/verify", async (ctx) => {
    const gate = await gateFetch(ctx.request);
    if (gate.denied) {
      ctx.set.status = gate.denied.status;
      return gate.denied.body;
    }
    const { portfolio, userId } = gate.owner;
    if (!portfolio.connectedPortfolio) {
      ctx.set.status = 404;
      return { error: "Connect a portfolio first." };
    }
    const limited = await fetchBudgetDenied(ctx.request, userId);
    if (limited) return limited;
    const outcome = await refreshConnectedPortfolio(portfolio.connectedPortfolio, portfolio.slug);
    return actionResult(outcome, portfolio.slug, true);
  })

  .patch(
    "/",
    async (ctx) => {
      const owner = await loadOwnerPortfolio(ctx.request);
      if (owner.error === "unauthorized") {
        ctx.set.status = 401;
        return { error: "Unauthorized" };
      }
      const row = owner.error ? null : owner.portfolio.connectedPortfolio;
      if (!row || owner.error) {
        ctx.set.status = 404;
        return { error: "Connect a portfolio first." };
      }
      if (ctx.body.isPrimary && row.fetchStatus !== "ok" && !row.title) {
        ctx.set.status = 409;
        return {
          error: "We need to read your site once before it can be your primary portfolio. Refresh it and try again.",
        };
      }
      const updated = await prisma.connectedPortfolio.update({
        where: { id: row.id },
        data: { isPrimary: ctx.body.isPrimary },
      });
      // Primary decides whose details recruiters search, so the embedding must follow.
      if (updated.isPrimary !== row.isPrimary) {
        await markPortfolioEmbeddingStale(owner.portfolio.id);
      }
      return { connectedPortfolio: toOwnerConnectedPortfolio(updated, owner.portfolio.slug) };
    },
    { body: t.Object({ isPrimary: t.Boolean() }) },
  )

  .delete("/", async (ctx) => {
    const owner = await loadOwnerPortfolio(ctx.request);
    if (owner.error === "unauthorized") {
      ctx.set.status = 401;
      return { error: "Unauthorized" };
    }
    if (owner.error === "no_portfolio" || !owner.portfolio.connectedPortfolio) {
      return { success: true };
    }
    await prisma.connectedPortfolio.delete({ where: { portfolioId: owner.portfolio.id } });
    await markPortfolioEmbeddingStale(owner.portfolio.id);
    return { success: true };
  })

  .get("/viewers", async (ctx) => {
    const session = await getSession(ctx.request);
    if (!session) {
      ctx.set.status = 401;
      return { error: "Unauthorized" };
    }
    const limited = await enforceAnalyticsMeRateLimit(session.userId);
    if (limited) return limited;

    const portfolio = await prisma.portfolio.findUnique({
      where: { userId: session.userId },
      select: { id: true, connectedPortfolio: { select: { id: true } } },
    });
    if (!portfolio) {
      const empty: PortfolioViewersSummary = {
        totalViews: 0,
        viewsThisWeek: 0,
        totalVisits: 0,
        visitsThisWeek: 0,
        companies: [],
        hasConnectedPortfolio: false,
      };
      return empty;
    }

    const weekAgo = new Date(Date.now() - WEEK_MS);
    const companyEvent = {
      select: { organizationId: true, organizationName: true },
    } as const;
    const [totalViews, viewsThisWeek, totalVisits, visitsThisWeek, views, visits] =
      await Promise.all([
        prisma.portfolioView.count({ where: { portfolioId: portfolio.id } }),
        prisma.portfolioView.count({
          where: { portfolioId: portfolio.id, viewedAt: { gte: weekAgo } },
        }),
        prisma.connectedPortfolioClick.count({ where: { portfolioId: portfolio.id } }),
        prisma.connectedPortfolioClick.count({
          where: { portfolioId: portfolio.id, clickedAt: { gte: weekAgo } },
        }),
        prisma.portfolioView.findMany({
          where: { portfolioId: portfolio.id, organizationId: { not: null } },
          select: { ...companyEvent.select, viewedAt: true },
          orderBy: { viewedAt: "desc" },
          take: COMPANY_EVENT_LIMIT,
        }),
        prisma.connectedPortfolioClick.findMany({
          where: { portfolioId: portfolio.id, organizationId: { not: null } },
          select: { ...companyEvent.select, clickedAt: true },
          orderBy: { clickedAt: "desc" },
          take: COMPANY_EVENT_LIMIT,
        }),
      ]);

    const summary: PortfolioViewersSummary = {
      totalViews,
      viewsThisWeek,
      totalVisits,
      visitsThisWeek,
      companies: summarizeViewerCompanies({
        views: views.map((v) => ({ ...v, at: v.viewedAt })),
        visits: visits.map((v) => ({ ...v, at: v.clickedAt })),
      }).slice(0, 50),
      hasConnectedPortfolio: Boolean(portfolio.connectedPortfolio),
    };
    return summary;
  });
