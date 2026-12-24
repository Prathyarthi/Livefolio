import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getClientIp } from "@/lib/slug-claim-rate-limit";

const TEN_MINUTES_MS = 10 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Each manual read of the site's details uses AI. */
const PROFILE_EXTRACTIONS_PER_DAY = 10;

/** Connect, refresh and verify each fetch a third-party site, so they share one budget. */
const USER_10M_LIMIT = 8;
const USER_HOUR_LIMIT = 25;
const IP_HOUR_LIMIT = 60;

function bucketKey(prefix: string, identifier: string, windowStart: number) {
  const digest = createHash("sha256").update(identifier).digest("hex");
  return `${prefix}:${digest}:${windowStart}`;
}

async function consume(prefix: string, identifier: string, windowMs: number, limit: number) {
  const now = Date.now();
  const windowStart = Math.floor(now / windowMs) * windowMs;
  const expiresAt = new Date(windowStart + windowMs);
  const key = bucketKey(prefix, identifier, windowStart);
  const bucket = await prisma.rateLimitBucket.upsert({
    where: { key },
    create: { key, count: 1, expiresAt },
    update: { count: { increment: 1 }, expiresAt },
    select: { count: true },
  });
  if (bucket.count <= limit) return null;
  return Math.max(1, Math.ceil((expiresAt.getTime() - now) / 1000));
}

/** Seconds to wait, or null when allowed. Fails closed. */
export async function enforceConnectedPortfolioFetchLimit(
  userId: string,
  request: Request,
): Promise<number | null> {
  try {
    return (
      (await consume("connected-portfolio:user:10m", userId, TEN_MINUTES_MS, USER_10M_LIMIT))
      ?? (await consume("connected-portfolio:user:1h", userId, HOUR_MS, USER_HOUR_LIMIT))
      ?? (await consume("connected-portfolio:ip:1h", getClientIp(request) ?? "unknown", HOUR_MS, IP_HOUR_LIMIT))
    );
  } catch (error) {
    console.error("[connected-portfolio.rate-limit] failed", error);
    return 60;
  }
}

/** True when another AI read of this profile's site is allowed today. Fails closed. */
export async function allowSiteProfileExtraction(portfolioId: string): Promise<boolean> {
  try {
    return (
      (await consume("connected-portfolio:profile:1d", portfolioId, DAY_MS, PROFILE_EXTRACTIONS_PER_DAY))
      === null
    );
  } catch (error) {
    console.error("[connected-portfolio.rate-limit] profile budget failed", error);
    return false;
  }
}