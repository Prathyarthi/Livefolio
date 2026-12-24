import type { ConnectedPortfolio } from "@/db/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  getAppOrigin,
  getPortfolioPublicUrl,
  getPortfolioRootDomain,
} from "@/lib/domain";
import { parsePortfolioPage } from "@/features/connected-portfolio/lib/html";
import {
  detectOwnershipProof,
  verificationMetaTag,
  type VerificationMethod,
} from "@/features/connected-portfolio/lib/verify";
import {
  platformLabel,
  type ConnectedPortfolioPlatform,
} from "@/features/connected-portfolio/lib/url";
import type {
  OwnerConnectedPortfolio,
  PublicConnectedPortfolio,
} from "@/features/connected-portfolio/lib/types";
import { fetchPortfolioPage, type FetchStatus } from "./fetch-page";

/** Livefolio's own hosts cannot be connected as an external portfolio. */
export function livefolioHosts(): string[] {
  const hosts = new Set<string>([getPortfolioRootDomain()]);
  try {
    hosts.add(new URL(getAppOrigin()).hostname);
  } catch {
    // Missing app origin only matters in misconfigured environments.
  }
  return [...hosts].filter((h) => h.includes("."));
}

/** URLs that count as a link back to this profile. */
export function profileUrlsForSlug(slug: string | null | undefined): string[] {
  if (!slug) return [];
  return [getPortfolioPublicUrl(slug)];
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function toPublicConnectedPortfolio(row: ConnectedPortfolio): PublicConnectedPortfolio {
  return {
    url: row.url,
    platform: row.platform as ConnectedPortfolioPlatform,
    platformLabel: platformLabel(row.platform),
    hostname: hostnameOf(row.url),
    title: row.title,
    description: row.description,
    previewImageUrl: row.previewImageUrl,
    faviconUrl: row.faviconUrl,
    verified: row.verified,
    isPrimary: row.isPrimary,
  };
}

export function toOwnerConnectedPortfolio(
  row: ConnectedPortfolio,
  slug: string | null,
): OwnerConnectedPortfolio {
  const profileUrl = slug ? getPortfolioPublicUrl(slug) : null;
  return {
    ...toPublicConnectedPortfolio(row),
    fetchStatus: row.fetchStatus as OwnerConnectedPortfolio["fetchStatus"],
    fetchError: row.fetchError,
    lastFetchedAt: row.lastFetchedAt?.toISOString() ?? null,
    verifiedAt: row.verifiedAt?.toISOString() ?? null,
    verifiedMethod: (row.verifiedMethod as VerificationMethod | null) ?? null,
    verification: {
      metaTag: verificationMetaTag(row.verificationToken),
      profileUrl,
    },
  };
}

export type RefreshOutcome = {
  row: ConnectedPortfolio;
  fetch: { ok: boolean; status: FetchStatus; error: string | null };
  proof: VerificationMethod | null;
};

/**
 * Re-fetch the site, store fresh metadata and re-check ownership.
 * A failed fetch keeps the last good metadata and verification. A successful fetch
 * sets verification from what is on the page now, so removing the proof drops the badge.
 */
export async function refreshConnectedPortfolio(
  row: ConnectedPortfolio,
  slug: string | null,
): Promise<RefreshOutcome> {
  const now = new Date();
  const page = await fetchPortfolioPage(row.url);

  if (!page.ok) {
    const updated = await prisma.connectedPortfolio.update({
      where: { id: row.id },
      data: { fetchStatus: page.status, fetchError: page.error, lastFetchedAt: now },
    });
    return {
      row: updated,
      fetch: { ok: false, status: page.status, error: page.error },
      proof: null,
    };
  }

  const parsed = parsePortfolioPage(page.html, page.finalUrl);
  const proof = detectOwnershipProof(page.html, {
    token: row.verificationToken,
    profileUrls: profileUrlsForSlug(slug),
  });

  const updated = await prisma.connectedPortfolio.update({
    where: { id: row.id },
    data: {
      title: parsed.title,
      description: parsed.description,
      previewImageUrl: parsed.previewImageUrl,
      faviconUrl: parsed.faviconUrl,
      fetchStatus: "ok",
      fetchError: null,
      lastFetchedAt: now,
      verified: proof !== null,
      verifiedAt: proof ? (row.verified ? row.verifiedAt ?? now : now) : null,
      verifiedMethod: proof,
    },
  });

  if (updated.title !== row.title || updated.description !== row.description) {
    await markPortfolioEmbeddingStale(row.portfolioId);
  }

  return { row: updated, fetch: { ok: true, status: "ok", error: null }, proof };
}

/**
 * Lets the lazy embedding backfill pick up new portfolio details. Raw SQL so
 * `updatedAt` (a ranking freshness signal) does not move on routine refreshes.
 */
export async function markPortfolioEmbeddingStale(portfolioId: string) {
  await prisma.$executeRaw`
    UPDATE "portfolios" SET "embeddingHash" = NULL WHERE "id" = ${portfolioId}
  `;
}