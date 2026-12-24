import type { SiteProfile } from "./site-profile";
import type { ConnectedPortfolioPlatform } from "./url";

/** Safe to show anywhere the profile itself is shown. */
export type PublicConnectedPortfolio = {
  url: string;
  /** A ConnectedPortfolioPlatform; plain string so stored snapshots stay compatible. */
  platform: ConnectedPortfolioPlatform | (string & {});
  platformLabel: string;
  hostname: string;
  title: string | null;
  description: string | null;
  previewImageUrl: string | null;
  faviconUrl: string | null;
  verified: boolean;
  /** The candidate chose this site over their Livefolio template as their main portfolio. */
  isPrimary: boolean;
};

/** Owner-only view, including verification instructions. */
export type OwnerConnectedPortfolio = PublicConnectedPortfolio & {
  fetchStatus: "pending" | "ok" | "blocked" | "timeout" | "failed";
  fetchError: string | null;
  lastFetchedAt: string | null;
  verifiedAt: string | null;
  verifiedMethod: "meta" | "link" | null;
  verification: {
    metaTag: string;
    profileUrl: string | null;
  };
};

export type ConnectedPortfolioActionResult = {
  connectedPortfolio: OwnerConnectedPortfolio | null;
  fetch: { ok: boolean; status: string; error: string | null };
  /** Present on verify: whether either proof was found on this check. */
  verification?: { found: boolean; method: "meta" | "link" | null };
};

export type SiteDetailsStatus = "reading" | "ready" | "empty" | "failed";

/** Owner view of the details read from their site. */
export type OwnerSiteDetails = {
  status: SiteDetailsStatus;
  error: string | null;
  readAt: string | null;
  /** From the last successful read; kept while a newer read runs or after it fails. */
  details: SiteProfile | null;
};

export const PORTFOLIO_SITE_TABS = ["overview", "details", "verification", "viewers"] as const;
export type PortfolioSiteTab = (typeof PORTFOLIO_SITE_TABS)[number];

export function parsePortfolioSiteTab(value: unknown): PortfolioSiteTab {
  return (PORTFOLIO_SITE_TABS as readonly unknown[]).includes(value)
    ? (value as PortfolioSiteTab)
    : "overview";
}

export type PortfolioViewersSummary = {
  totalViews: number;
  viewsThisWeek: number;
  totalVisits: number;
  visitsThisWeek: number;
  companies: Array<{
    organizationId: string;
    name: string;
    views: number;
    visits: number;
    lastSeenAt: string;
  }>;
  hasConnectedPortfolio: boolean;
};