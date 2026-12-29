import type { Prisma } from "@/db/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ensureUserPortfolio } from "@/lib/ensure-portfolio";
import type {
  ApplicationSnapshotData,
  ConnectedPortfolioSnapshot,
} from "@/features/applications/lib/types";
import { linkedInSnapshotFromImport } from "@/features/applications/lib/linkedin-snapshot";
import { platformLabel } from "@/features/connected-portfolio/lib/url";
import {
  applySiteProfileToSnapshot,
  siteProfileHasDetails,
  type SiteProfile,
} from "@/features/connected-portfolio/lib/site-profile";

const EMPTY_SITE_PROFILE: SiteProfile = {
  name: "",
  headline: "",
  summary: "",
  location: null,
  experiences: [],
  educations: [],
  skills: [],
  projects: [],
  certifications: [],
  achievements: [],
  socialProfiles: [],
  customSections: [],
};
import {
  isSiteDetailsReading,
  storedSiteProfile,
} from "@/features/connected-portfolio/server/site-details";

export type { ApplicationSnapshotData };

export const applicationSnapshotInclude = {
  experiences: { orderBy: { sortOrder: "asc" as const } },
  educations: { orderBy: { sortOrder: "asc" as const } },
  skills: { orderBy: { sortOrder: "asc" as const } },
  projects: { orderBy: { sortOrder: "asc" as const } },
  articles: { orderBy: { sortOrder: "asc" as const } },
  socialProfiles: true,
  certifications: { orderBy: { sortOrder: "asc" as const } },
  achievements: { orderBy: { sortOrder: "asc" as const } },
  customSections: { orderBy: { sortOrder: "asc" as const } },
  linkedinImport: { select: { profileData: true, lastSyncedAt: true } },
  connectedPortfolio: {
    select: {
      id: true,
      url: true,
      platform: true,
      title: true,
      description: true,
      previewImageUrl: true,
      faviconUrl: true,
      verified: true,
      isPrimary: true,
      siteProfile: true,
    },
  },
} as const;

function toIso(date: Date | null | undefined): string | null {
  return date ? date.toISOString() : null;
}

export type ApplicationSnapshotResult = {
  portfolioId: string;
  data: ApplicationSnapshotData;
  /** The connected site is primary, so its details are the only ones sent. */
  sitePrimary: boolean;
  /** The primary site's details are still being read. */
  siteDetailsReading: boolean;
};

/**
 * The candidate's profile as it stands now. Someone whose only portfolio is their own
 * site gets their profile record created here. When the site is primary, only the details
 * read from it are sent; otherwise only the Livefolio's.
 */
export async function buildApplicationSnapshot(
  userId: string,
): Promise<ApplicationSnapshotResult> {
  const portfolio =
    (await prisma.portfolio.findUnique({ where: { userId }, include: applicationSnapshotInclude }))
    ?? (await prisma.portfolio.findUniqueOrThrow({
      where: { id: (await ensureUserPortfolio(userId)).id },
      include: applicationSnapshotInclude,
    }));

  const { data, leads, detailsFromSite } = resolveSnapshot(portfolio);
  const connected = portfolio.connectedPortfolio;

  // Only a primary site goes with the application.
  if (!leads) data.connectedPortfolio = null;
  return {
    portfolioId: portfolio.id,
    data,
    sitePrimary: leads,
    siteDetailsReading: leads && !detailsFromSite && isSiteDetailsReading(connected?.siteProfile),
  };
}

function connectedPortfolioToSnapshot(
  connected: NonNullable<SnapshotPortfolio["connectedPortfolio"]>,
): ConnectedPortfolioSnapshot {
  let hostname = connected.url;
  try {
    hostname = new URL(connected.url).hostname.replace(/^www\./, "");
  } catch {
    // Stored URLs are validated on write; keep the raw value if parsing ever fails.
  }
  return {
    url: connected.url,
    platform: connected.platform,
    platformLabel: platformLabel(connected.platform),
    hostname,
    title: connected.title,
    description: connected.description,
    previewImageUrl: connected.previewImageUrl,
    faviconUrl: connected.faviconUrl,
    verified: connected.verified,
    isPrimary: connected.isPrimary,
  };
}

export type SnapshotPortfolio = Prisma.PortfolioGetPayload<{
  include: typeof applicationSnapshotInclude;
}>;

/**
 * The profile as recruiters see it: the details read from the connected site when it is
 * primary, otherwise the Livefolio's.
 */
export function portfolioToSnapshot(
  portfolio: SnapshotPortfolio,
): ApplicationSnapshotData {
  return resolveSnapshot(portfolio).data;
}

function resolveSnapshot(portfolio: SnapshotPortfolio): {
  data: ApplicationSnapshotData;
  /** The site is primary, whether or not its details have been read yet. */
  leads: boolean;
  detailsFromSite: boolean;
} {
  const livefolio = livefolioToSnapshot(portfolio);
  const connected = portfolio.connectedPortfolio;
  if (!connected) return { data: livefolio, leads: false, detailsFromSite: false };

  const data = { ...livefolio, connectedPortfolio: connectedPortfolioToSnapshot(connected) };
  if (!connected.isPrimary) return { data, leads: false, detailsFromSite: false };

  // The primary site is the only source of details; until it is read there are none.
  const siteProfile = storedSiteProfile(connected.siteProfile);
  const hasSiteDetails = siteProfileHasDetails(siteProfile);
  return {
    data: {
      ...applySiteProfileToSnapshot(data, siteProfile ?? EMPTY_SITE_PROFILE, connected.url),
      connectedPortfolio: {
        ...data.connectedPortfolio,
        detailsFromSite: hasSiteDetails,
        detailsReadAt: hasSiteDetails ? toIso(connected.siteProfile?.readAt) : null,
      },
    },
    leads: true,
    detailsFromSite: hasSiteDetails,
  };
}

function livefolioToSnapshot(portfolio: SnapshotPortfolio): ApplicationSnapshotData {
  const linkedin = portfolio.linkedinImport
    ? linkedInSnapshotFromImport(portfolio.linkedinImport)
    : null;
  return {
    version: 1,
    capturedAt: new Date().toISOString(),
    profile: {
      title: portfolio.title,
      headline: portfolio.headline,
      summary: portfolio.summary,
      avatarUrl: portfolio.avatarUrl,
      location: portfolio.location,
      contactEmail: portfolio.contactEmail,
      websiteUrl: portfolio.websiteUrl,
      slug: portfolio.slug,
    },
    experiences: portfolio.experiences.map((e) => ({
      company: e.company,
      role: e.role,
      description: e.description,
      startDate: toIso(e.startDate),
      endDate: toIso(e.endDate),
      startDatePrecision: e.startDatePrecision,
      endDatePrecision: e.endDatePrecision,
      location: e.location,
    })),
    educations: portfolio.educations.map((e) => ({
      institution: e.institution,
      degree: e.degree,
      field: e.field,
      description: e.description,
      startDate: toIso(e.startDate),
      endDate: toIso(e.endDate),
      startDatePrecision: e.startDatePrecision,
      endDatePrecision: e.endDatePrecision,
    })),
    skills: portfolio.skills.map((s) => ({
      name: s.name,
      category: s.category,
      level: s.level,
    })),
    projects: portfolio.projects.map((p) => ({
      title: p.title,
      description: p.description,
      liveUrl: p.liveUrl,
      sourceUrl: p.sourceUrl,
      techStack: p.techStack,
      featured: p.featured,
    })),
    articles: portfolio.articles.map((a) => ({
      title: a.title,
      description: a.description,
      url: a.url,
      tags: a.tags,
      publishedAt: toIso(a.publishedAt),
    })),
    certifications: portfolio.certifications.map((c) => ({
      name: c.name,
      issuer: c.issuer,
      issueDate: toIso(c.issueDate),
      issueDatePrecision: c.issueDatePrecision,
      url: c.url,
    })),
    achievements: portfolio.achievements.map((a) => ({
      title: a.title,
      date: toIso(a.date),
      datePrecision: a.datePrecision,
    })),
    socialProfiles: portfolio.socialProfiles.map((s) => ({
      platform: s.platform,
      url: s.url,
      username: s.username,
      cachedStats: s.cachedStats ?? null,
      // A LinkedIn import is a real sync even though it stores no cachedStats.
      ...(linkedin && s.platform.toLowerCase() === "linkedin" ? { connected: true } : {}),
    })),
    linkedin,
    connectedPortfolio: null,
    customSections: portfolio.customSections.map((c) => ({
      sectionType: c.sectionType,
      label: c.label,
      items: c.items,
    })),
  };
}

export function snapshotAsJson(
  data: ApplicationSnapshotData,
): Prisma.InputJsonValue {
  return data as unknown as Prisma.InputJsonValue;
}
