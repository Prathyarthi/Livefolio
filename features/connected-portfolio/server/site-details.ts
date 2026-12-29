import { after } from "next/server";
import type { Prisma, SiteProfile as SiteProfileRow } from "@/db/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/notifications";
import {
  siteProfileFromStored,
  type SiteProfile,
} from "@/features/connected-portfolio/lib/site-profile";
import type { OwnerSiteDetails, SiteDetailsStatus } from "@/features/connected-portfolio/lib/types";
import { readSiteDetails, type SiteReadResult } from "./extract-profile";
import { markPortfolioEmbeddingStale } from "./service";

/** A read that has not finished by now was cut off; the owner can read again. */
const READ_STALE_MS = 10 * 60 * 1000;
const DETAILS_HREF = "/dashboard/portfolio-site?tab=details";

const READ_ERRORS: Record<Exclude<SiteReadResult, { ok: true }>["reason"], string> = {
  unreachable: "We could not open your site. Check that it is online, then read it again.",
  no_text:
    "We could not find your details on the page you connected. Sites that load their text with JavaScript cannot be read yet, so add your details to Livefolio instead.",
  rate_limited: "Your site was read many times today. Try again tomorrow.",
  failed: "We could not read your site this time. Try again in a few minutes.",
};

type ReadTarget = { id: string; url: string; portfolioId: string };

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Details are only stored by a successful read, which also sets `readAt`. */
export function storedSiteProfile(row: SiteProfileRow | null | undefined): SiteProfile | null {
  return row?.readAt ? siteProfileFromStored(row) : null;
}

export function isSiteDetailsReading(row: SiteProfileRow | null | undefined): boolean {
  return row?.status === "reading" && Date.now() - row.readStartedAt.getTime() <= READ_STALE_MS;
}

export function toOwnerSiteDetails(row: SiteProfileRow | null): OwnerSiteDetails | null {
  if (!row) return null;
  const cutOff = row.status === "reading" && !isSiteDetailsReading(row);
  return {
    status: cutOff ? "failed" : (row.status as SiteDetailsStatus),
    error: cutOff ? "Reading your site took too long. Read it again." : row.error,
    readAt: row.readAt?.toISOString() ?? null,
    details: storedSiteProfile(row),
  };
}

function runAfterResponse(task: () => Promise<unknown>) {
  try {
    after(task);
  } catch {
    // Outside a request (scripts, tests) there is nothing to wait for.
    void task();
  }
}

/**
 * Starts reading the site's details in the background. The request returns right away,
 * and the owner gets a notification when the read finishes.
 */
export async function startSiteDetailsRead(site: ReadTarget, userId: string): Promise<SiteProfileRow> {
  const readStartedAt = new Date();
  // Details from a previous link never carry over to a new one.
  await prisma.siteProfile.deleteMany({
    where: { connectedPortfolioId: site.id, sourceUrl: { not: site.url } },
  });
  const row = await prisma.siteProfile.upsert({
    where: { connectedPortfolioId: site.id },
    create: { connectedPortfolioId: site.id, sourceUrl: site.url, readStartedAt },
    update: { status: "reading", error: null, readStartedAt },
  });
  runAfterResponse(() => finishSiteDetailsRead(site, userId, readStartedAt));
  return row;
}

async function finishSiteDetailsRead(site: ReadTarget, userId: string, readStartedAt: Date) {
  let result: SiteReadResult;
  try {
    result = await readSiteDetails(site.url, site.portfolioId);
  } catch (error) {
    console.error("[connected-portfolio.details] read failed", { id: site.id, error });
    result = { ok: false, reason: "failed" };
  }

  // Only the read that is still current may write: a newer read or a changed link wins.
  const current = { connectedPortfolioId: site.id, sourceUrl: site.url, readStartedAt };
  const written = await prisma.siteProfile.updateMany({
    where: current,
    data: result.ok
      ? { status: "ready", error: null, readAt: new Date(), ...detailColumns(result.profile) }
      : { status: result.reason === "no_text" ? "empty" : "failed", error: READ_ERRORS[result.reason] },
  });
  if (written.count === 0) return;
  // New details change how recruiters see this profile, so its search vector is rebuilt.
  if (result.ok) await markPortfolioEmbeddingStale(site.portfolioId).catch(() => undefined);

  const host = hostnameOf(site.url);
  void notify(
    result.ok
      ? {
          userId,
          type: "portfolio_site.details_ready",
          title: "Your portfolio site details are ready",
          body: `We read your details from ${host}. Check them, then apply to jobs right away.`,
          href: DETAILS_HREF,
        }
      : {
          userId,
          type: "portfolio_site.details_failed",
          title: `We could not read ${host}`,
          body: READ_ERRORS[result.reason],
          href: DETAILS_HREF,
          metadata: { reason: result.reason },
        },
  );
}

function detailColumns(profile: SiteProfile) {
  const json = (value: unknown) => value as Prisma.InputJsonValue;
  return {
    name: profile.name,
    headline: profile.headline,
    summary: profile.summary,
    location: profile.location,
    experiences: json(profile.experiences),
    educations: json(profile.educations),
    skills: json(profile.skills),
    projects: json(profile.projects),
    certifications: json(profile.certifications),
    achievements: json(profile.achievements),
    socialProfiles: json(profile.socialProfiles),
    customSections: json(profile.customSections),
  };
}
