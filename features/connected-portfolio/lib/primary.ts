import { getAppOrigin, getPortfolioPublicUrl } from "@/lib/domain";

export type PrimaryPortfolioKind = "livefolio" | "site";

export type PrimaryPortfolioLink = {
  kind: PrimaryPortfolioKind;
  href: string;
  label: string;
};

/** Tracked redirect to the candidate's connected site; records the click and the viewer's company. */
export function portfolioSiteTrackingUrl(slug: string): string {
  return `${getAppOrigin()}/go/portfolio/${slug}`;
}

/** The site leads for recruiters when the candidate made it primary. */
export function siteLeadsSnapshot(
  connected: { isPrimary?: boolean } | null | undefined,
): boolean {
  return Boolean(connected?.isPrimary);
}

/**
 * Where "view this person's portfolio" should lead for recruiters: the connected site when it
 * leads, otherwise their Livefolio. Null when there is no public profile.
 */
export function primaryPortfolioLink(input: {
  slug?: string | null;
  sitePrimary?: boolean | null;
}): PrimaryPortfolioLink | null {
  const slug = input.slug?.trim();
  if (!slug) return null;
  if (input.sitePrimary) {
    return { kind: "site", href: portfolioSiteTrackingUrl(slug), label: "Portfolio" };
  }
  return { kind: "livefolio", href: getPortfolioPublicUrl(slug), label: "Livefolio" };
}