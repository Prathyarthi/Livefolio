import Elysia, { t } from "elysia";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { resolveAccessForUser } from "@/lib/entitlements";
import { resolveViewerAttribution } from "@/features/connected-portfolio/server/viewer";
import {
  buildHourlyBuckets,
  buildHourlySeries,
  buildLast7DayBuckets,
  buildLast30DayBuckets,
  computeWeekOverWeekChange,
  findBestStreak,
  findPeakDay,
  findPeakHour,
  formatHourLabel,
  startOfDay,
} from "@/features/analytics/lib/stats";
import {
  CLICK_TYPE_LABELS,
  isClickType,
  MAX_CLICK_LABEL_CHARS,
  MAX_CLICK_URL_CHARS,
  type ClickType,
} from "@/features/analytics/lib/click-types";
import {
  getAnalyticsCacheTtlMinutes,
  getCachedAnalyticsStats,
  setCachedAnalyticsStats,
} from "@/features/analytics/lib/stats-cache";
import {
  enforceAnalyticsClickRateLimit,
  enforceAnalyticsMeRateLimit,
  enforceAnalyticsViewRateLimit,
} from "@/lib/analytics-rate-limit";

const emptyStats = {
  isPublished: false,
  totalViews: 0,
  todayViews: 0,
  last7Days: 0,
  last30Days: 0,
  previous7Days: 0,
  weekOverWeekChange: null as number | null,
  avgDaily7Days: 0,
  avgDaily30Days: 0,
  peakHour: null as { hour: number; label: string; count: number } | null,
  peakDay: null as { date: string; count: number } | null,
  bestStreak: 0,
  daily: buildLast7DayBuckets([]),
  daily30: buildLast30DayBuckets([]),
  hourly: buildHourlySeries([]),
  totalClicks: 0,
  clicksLast30Days: 0,
  topLinks: [] as Array<{
    type: string;
    typeLabel: string;
    label: string;
    url: string;
    count: number;
  }>,
  clicksByType: [] as Array<{ type: string; typeLabel: string; count: number }>,
};

type AnalyticsStatsPayload = typeof emptyStats & {
  isPublished: boolean;
};

function truncate(value: string, max: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= max) return trimmed;
  return trimmed.slice(0, max);
}

function normalizeUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return truncate(url.toString(), MAX_CLICK_URL_CHARS);
  } catch {
    return null;
  }
}

async function loadAnalyticsStats(
  portfolioId: string,
  isPublished: boolean,
  now: Date,
): Promise<AnalyticsStatsPayload> {
  const todayStart = startOfDay(now);
  const sevenDaysAgo = startOfDay(now);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  const fourteenDaysAgo = startOfDay(now);
  fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 14);

  const thirtyDaysAgo = startOfDay(now);
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const [
    totalViews,
    todayViews,
    last7Days,
    previous7Days,
    last30Days,
    recentViews,
    monthlyViews,
    totalClicks,
    clicksLast30Days,
    clickGroups,
    clickTypeGroups,
  ] = await Promise.all([
    prisma.portfolioView.count({ where: { portfolioId } }),
    prisma.portfolioView.count({
      where: { portfolioId, viewedAt: { gte: todayStart } },
    }),
    prisma.portfolioView.count({
      where: { portfolioId, viewedAt: { gte: sevenDaysAgo } },
    }),
    prisma.portfolioView.count({
      where: {
        portfolioId,
        viewedAt: { gte: fourteenDaysAgo, lt: sevenDaysAgo },
      },
    }),
    prisma.portfolioView.count({
      where: { portfolioId, viewedAt: { gte: thirtyDaysAgo } },
    }),
    prisma.portfolioView.findMany({
      where: { portfolioId, viewedAt: { gte: sevenDaysAgo } },
      select: { viewedAt: true },
      orderBy: { viewedAt: "asc" },
    }),
    prisma.portfolioView.findMany({
      where: { portfolioId, viewedAt: { gte: thirtyDaysAgo } },
      select: { viewedAt: true },
      orderBy: { viewedAt: "asc" },
    }),
    prisma.portfolioClick.count({ where: { portfolioId } }),
    prisma.portfolioClick.count({
      where: { portfolioId, clickedAt: { gte: thirtyDaysAgo } },
    }),
    prisma.portfolioClick.groupBy({
      by: ["type", "label", "url"],
      where: { portfolioId, clickedAt: { gte: thirtyDaysAgo } },
      _count: { _all: true },
    }),
    prisma.portfolioClick.groupBy({
      by: ["type"],
      where: { portfolioId, clickedAt: { gte: thirtyDaysAgo } },
      _count: { _all: true },
    }),
  ]);

  const hourlyBuckets = buildHourlyBuckets(monthlyViews);
  const peak = findPeakHour(hourlyBuckets);
  const daily30 = buildLast30DayBuckets(monthlyViews, now);
  const peakDay = findPeakDay(daily30);
  const weekOverWeekChange = computeWeekOverWeekChange(last7Days, previous7Days);

  const topLinks = clickGroups
    .map((row) => {
      const type = isClickType(row.type) ? row.type : "outbound";
      return {
        type,
        typeLabel: CLICK_TYPE_LABELS[type],
        label: row.label || row.url,
        url: row.url,
        count: row._count._all,
      };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const clicksByType = clickTypeGroups
    .map((row) => {
      const type = isClickType(row.type) ? row.type : "outbound";
      return {
        type,
        typeLabel: CLICK_TYPE_LABELS[type],
        count: row._count._all,
      };
    })
    .sort((a, b) => b.count - a.count);

  return {
    isPublished,
    totalViews,
    todayViews,
    last7Days,
    last30Days,
    previous7Days,
    weekOverWeekChange,
    avgDaily7Days: Math.round((last7Days / 7) * 10) / 10,
    avgDaily30Days: Math.round((last30Days / 30) * 10) / 10,
    peakHour: peak
      ? {
          hour: peak.hour,
          label: formatHourLabel(peak.hour),
          count: peak.count,
        }
      : null,
    peakDay,
    bestStreak: findBestStreak(daily30),
    daily: buildLast7DayBuckets(recentViews, now),
    daily30,
    hourly: buildHourlySeries(monthlyViews),
    totalClicks,
    clicksLast30Days,
    topLinks,
    clicksByType,
  };
}

export const analytics = new Elysia({ prefix: "/analytics" })
  .onError(({ code, error, request, set }) => {
    if (code === "PARSE") {
      set.status = 400;
      return { error: "Invalid request" };
    }
    if (code === "VALIDATION" || code === "NOT_FOUND") return;
    console.error(
      `[analytics] ${request.method} ${new URL(request.url).pathname} failed`,
      error,
    );
    set.status = 500;
    return { error: "Something went wrong. Please try again." };
  })
  .post(
    "/view",
    async (ctx) => {
      const rateLimitResponse = await enforceAnalyticsViewRateLimit(ctx.request);
      if (rateLimitResponse) return rateLimitResponse;

      let slug: string | undefined;

      try {
        const body = (await ctx.request.json()) as { slug?: string };
        slug = body.slug?.trim().toLowerCase();
      } catch {
        ctx.set.status = 400;
        return { error: "Invalid request" };
      }

      if (!slug) {
        ctx.set.status = 400;
        return { error: "Slug is required" };
      }

      const portfolio = await prisma.portfolio.findFirst({
        where: { slug, isPublished: true },
        select: { id: true, userId: true },
      });

      if (!portfolio) {
        ctx.set.status = 404;
        return { error: "Not found" };
      }

      const viewer = await resolveViewerAttribution(ctx.request, portfolio.userId);

      await prisma.portfolioView.create({
        data: { portfolioId: portfolio.id, ...viewer },
      });

      return { ok: true };
    },
    // Profiles on subdomains send this as text/plain to avoid a CORS preflight,
    // so the body is read as JSON whatever its content type.
    { parse: "none" },
  )
  .post(
    "/click",
    async (ctx) => {
      const rateLimitResponse = await enforceAnalyticsClickRateLimit(ctx.request);
      if (rateLimitResponse) return rateLimitResponse;

      const slug =
        typeof ctx.body.slug === "string"
          ? ctx.body.slug.trim().toLowerCase()
          : "";
      if (!slug) {
        ctx.set.status = 400;
        return { error: "Slug is required" };
      }

      const type: ClickType = isClickType(ctx.body.type) ? ctx.body.type : "outbound";
      const url =
        typeof ctx.body.url === "string" ? normalizeUrl(ctx.body.url) : null;
      if (!url) {
        ctx.set.status = 400;
        return { error: "Valid url is required" };
      }

      const label =
        typeof ctx.body.label === "string"
          ? truncate(ctx.body.label, MAX_CLICK_LABEL_CHARS)
          : "";
      const targetId =
        typeof ctx.body.targetId === "string" && ctx.body.targetId.trim()
          ? truncate(ctx.body.targetId.trim(), 64)
          : null;

      const portfolio = await prisma.portfolio.findFirst({
        where: { slug, isPublished: true },
        select: { id: true },
      });

      if (!portfolio) {
        ctx.set.status = 404;
        return { error: "Not found" };
      }

      await prisma.portfolioClick.create({
        data: {
          portfolioId: portfolio.id,
          type,
          label,
          url,
          targetId,
        },
      });

      return { ok: true };
    },
    {
      body: t.Object({
        slug: t.Optional(t.String()),
        type: t.Optional(t.String()),
        label: t.Optional(t.String()),
        url: t.Optional(t.String()),
        targetId: t.Optional(t.String()),
      }),
    },
  )
  .get(
    "/me",
    async (ctx) => {
      const session = await getSession(ctx.request);
      if (!session?.userId) {
        ctx.set.status = 401;
        return { error: "Unauthorized" };
      }

      const rateLimitResponse = await enforceAnalyticsMeRateLimit(session.userId);
      if (rateLimitResponse) return rateLimitResponse;

      const user = await prisma.user.findUnique({
        where: { id: session.userId },
        include: { portfolio: { select: { id: true, isPublished: true } } },
      });

      if (!user) {
        ctx.set.status = 404;
        return { error: "User not found" };
      }

      const access = resolveAccessForUser(user);

      if (!access.canUseAnalytics) {
        ctx.set.status = 403;
        return { error: "Analytics is a Pro feature", access };
      }

      const portfolioId = user.portfolio?.id;
      const cacheTtlMinutes = getAnalyticsCacheTtlMinutes();
      if (!portfolioId) {
        const generatedAt = new Date().toISOString();
        return {
          access,
          ...emptyStats,
          cached: false,
          generatedAt,
          cacheExpiresAt: null,
          cacheTtlMinutes,
        };
      }

      const forceRefresh = ctx.query.refresh === "1";
      const cached = forceRefresh
        ? null
        : getCachedAnalyticsStats<AnalyticsStatsPayload>(portfolioId);

      if (cached) {
        return {
          access,
          ...cached.payload,
          cached: true,
          generatedAt: cached.generatedAt,
          cacheExpiresAt: new Date(cached.expiresAt).toISOString(),
          cacheTtlMinutes,
        };
      }

      const now = new Date();
      const stats = await loadAnalyticsStats(
        portfolioId,
        user.portfolio?.isPublished ?? false,
        now,
      );
      const entry = setCachedAnalyticsStats(portfolioId, stats, now);

      return {
        access,
        ...stats,
        cached: false,
        generatedAt: entry.generatedAt,
        cacheExpiresAt: new Date(entry.expiresAt).toISOString(),
        cacheTtlMinutes,
      };
    },
    {
      query: t.Object({
        refresh: t.Optional(t.String()),
      }),
    },
  );
