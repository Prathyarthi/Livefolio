import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientIp } from "@/lib/slug-claim-rate-limit";
import { redeemErrorMessage } from "@/lib/complimentary-pro";

const TEN_MINUTES_MS = 10 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const FAILED_PER_10M = 8;
const FAILED_PER_HOUR = 20;

export type RateLimitStore = {
  increment(
    key: string,
    expiresAt: Date,
  ): Promise<{ count: number }>;
  getCount(key: string): Promise<number>;
};

function bucketKey(prefix: string, identifier: string, windowStart: number) {
  const digest = createHash("sha256").update(identifier).digest("hex");
  return `${prefix}:${digest}:${windowStart}`;
}

const prismaStore: RateLimitStore = {
  async increment(key, expiresAt) {
    return prisma.rateLimitBucket.upsert({
      where: { key },
      create: { key, count: 1, expiresAt },
      update: { count: { increment: 1 }, expiresAt },
      select: { count: true },
    });
  },
  async getCount(key) {
    const bucket = await prisma.rateLimitBucket.findUnique({
      where: { key },
      select: { count: true },
    });
    return bucket?.count ?? 0;
  },
};

export function createMemoryRateLimitStore(): RateLimitStore & {
  buckets: Map<string, { count: number; expiresAt: Date }>;
} {
  const buckets = new Map<string, { count: number; expiresAt: Date }>();
  return {
    buckets,
    async increment(key, expiresAt) {
      const existing = buckets.get(key);
      if (!existing) {
        const created = { count: 1, expiresAt };
        buckets.set(key, created);
        return created;
      }
      existing.count += 1;
      existing.expiresAt = expiresAt;
      return existing;
    },
    async getCount(key) {
      return buckets.get(key)?.count ?? 0;
    },
  };
}

type WindowSpec = {
  prefix: string;
  id: string;
  windowMs: number;
  limit: number;
};

function windowsFor(userId: string, ip: string): WindowSpec[] {
  return [
    {
      prefix: "redeem:fail:user:10m",
      id: userId,
      windowMs: TEN_MINUTES_MS,
      limit: FAILED_PER_10M,
    },
    {
      prefix: "redeem:fail:user:1h",
      id: userId,
      windowMs: HOUR_MS,
      limit: FAILED_PER_HOUR,
    },
    {
      prefix: "redeem:fail:ip:10m",
      id: ip,
      windowMs: TEN_MINUTES_MS,
      limit: FAILED_PER_10M,
    },
    {
      prefix: "redeem:fail:ip:1h",
      id: ip,
      windowMs: HOUR_MS,
      limit: FAILED_PER_HOUR,
    },
  ];
}

async function firstExceededRetryAfter(
  store: RateLimitStore,
  specs: WindowSpec[],
  now: number,
  mode: "peek" | "increment",
): Promise<number | null> {
  let retryAfter: number | null = null;

  for (const window of specs) {
    const windowStart = Math.floor(now / window.windowMs) * window.windowMs;
    const expiresAt = new Date(windowStart + window.windowMs);
    const key = bucketKey(window.prefix, window.id, windowStart);
    const count =
      mode === "increment"
        ? (await store.increment(key, expiresAt)).count
        : await store.getCount(key);
    const exceeded =
      mode === "peek" ? count >= window.limit : count > window.limit;
    if (exceeded) {
      const seconds = Math.max(
        1,
        Math.ceil((expiresAt.getTime() - now) / 1000),
      );
      retryAfter = retryAfter == null ? seconds : Math.max(retryAfter, seconds);
    }
  }

  return retryAfter;
}

function rateLimitedResponse(retryAfter: number) {
  return NextResponse.json(
    {
      error: redeemErrorMessage("rate_limited"),
      reason: "rate_limited",
    },
    {
      status: 429,
      headers: { "Retry-After": String(retryAfter) },
    },
  );
}

export async function enforceRedeemRateLimit(params: {
  request: Request;
  userId: string;
  now?: Date;
  store?: RateLimitStore;
}): Promise<NextResponse | null> {
  const store = params.store ?? prismaStore;
  const now = (params.now ?? new Date()).getTime();
  const ip = getClientIp(params.request) ?? "unknown";

  try {
    const retryAfter = await firstExceededRetryAfter(
      store,
      windowsFor(params.userId, ip),
      now,
      "peek",
    );
    if (!retryAfter) return null;
    return rateLimitedResponse(retryAfter);
  } catch (error) {
    console.error("[redeem.rate-limit] peek failed", error);
    return rateLimitedResponse(60);
  }
}

/** Call only after a failed redeem attempt. */
export async function recordFailedRedeemAttempt(params: {
  request: Request;
  userId: string;
  now?: Date;
  store?: RateLimitStore;
}): Promise<NextResponse | null> {
  const store = params.store ?? prismaStore;
  const now = (params.now ?? new Date()).getTime();
  const ip = getClientIp(params.request) ?? "unknown";

  try {
    const retryAfter = await firstExceededRetryAfter(
      store,
      windowsFor(params.userId, ip),
      now,
      "increment",
    );
    if (!retryAfter) return null;
    return rateLimitedResponse(retryAfter);
  } catch (error) {
    console.error("[redeem.rate-limit] record failed", error);
    return rateLimitedResponse(60);
  }
}

export const __testing = {
  FAILED_PER_10M,
  FAILED_PER_HOUR,
  TEN_MINUTES_MS,
  HOUR_MS,
  bucketKey,
  windowsFor,
  firstExceededRetryAfter,
};