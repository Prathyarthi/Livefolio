import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getPortfolioPublicUrl } from "@/lib/domain";
import { enforceAnalyticsClickRateLimit } from "@/lib/analytics-rate-limit";
import { safeRedirectTarget } from "@/features/connected-portfolio/lib/url";
import { resolveViewerAttribution } from "@/features/connected-portfolio/server/viewer";

export const dynamic = "force-dynamic";

/**
 * Tracking link for "View portfolio". Only ever redirects to the URL stored for this
 * profile, never to a caller-supplied target, so it cannot be used as an open redirect.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const slug = (await params).slug.trim().toLowerCase();
  const portfolio = /^[a-z0-9-]{1,64}$/.test(slug)
    ? await prisma.portfolio.findFirst({
        where: { slug, isPublished: true },
        select: {
          id: true,
          userId: true,
          connectedPortfolio: { select: { url: true } },
        },
      })
    : null;

  const target = safeRedirectTarget(portfolio?.connectedPortfolio?.url);
  if (!portfolio || !target) {
    const fallback = portfolio ? getPortfolioPublicUrl(slug) : new URL("/", request.url).toString();
    return NextResponse.redirect(fallback, 302);
  }

  const limited = await enforceAnalyticsClickRateLimit(request);
  if (!limited) {
    try {
      const viewer = await resolveViewerAttribution(request, portfolio.userId);
      await prisma.connectedPortfolioClick.create({
        data: { portfolioId: portfolio.id, ...viewer },
      });
    } catch (error) {
      console.error("[connected-portfolio.go] failed to record visit", error);
    }
  }

  const response = NextResponse.redirect(target, 302);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return response;
}
