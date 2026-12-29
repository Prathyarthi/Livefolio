import type { ApplicationSnapshotData } from "@/features/applications/lib/types";
import type { ParsedResume } from "@/lib/gemini";
import {
  MAX_ACHIEVEMENT_TITLE_CHARS,
  MAX_CUSTOM_SECTIONS,
  MAX_SECTION_ROWS,
  MAX_SKILL_FIELD_CHARS,
  MAX_SKILLS,
  MAX_TECH_STACK_ITEM_CHARS,
  MAX_TECH_STACK_ITEMS,
  sanitizeImportedCustomSectionItems,
  sanitizeImportedLabel,
  sanitizeImportedLongText,
  sanitizeImportedStoredUrl,
  sanitizeImportedStringList,
} from "@/lib/content-policy";
import { normalizeDatePrecision, normalizeEndDatePrecision } from "@/lib/portfolio-date";
import { MAX_SITE_PROJECTS } from "./site-text";

/** Details read from a connected site, in the same shape recruiters see for a Livefolio. */
export type SiteProfile = {
  name: string;
  headline: string;
  summary: string;
  location: string | null;
  experiences: ApplicationSnapshotData["experiences"];
  educations: ApplicationSnapshotData["educations"];
  skills: ApplicationSnapshotData["skills"];
  projects: ApplicationSnapshotData["projects"];
  certifications: ApplicationSnapshotData["certifications"];
  achievements: ApplicationSnapshotData["achievements"];
  socialProfiles: Array<{ platform: string; url: string; username: string | null }>;
  customSections: Array<{ sectionType: string; label: string; items: Record<string, unknown>[] }>;
};

const SITE_PROFILE_LIST_KEYS = [
  "experiences",
  "educations",
  "skills",
  "projects",
  "certifications",
  "achievements",
  "socialProfiles",
  "customSections",
] as const;

/** Columns of a stored `site_profiles` row that hold the details. */
export type StoredSiteProfile = Pick<SiteProfile, "name" | "headline" | "summary" | "location">
  & Record<(typeof SITE_PROFILE_LIST_KEYS)[number], unknown>;

/** Details from a stored row. Rows are written by `buildSiteProfile`, so only the array shape is re-checked. */
export function siteProfileFromStored(row: StoredSiteProfile): SiteProfile {
  const lists = Object.fromEntries(
    SITE_PROFILE_LIST_KEYS.map((key) => [key, Array.isArray(row[key]) ? row[key] : []]),
  ) as Pick<SiteProfile, (typeof SITE_PROFILE_LIST_KEYS)[number]>;
  return { name: row.name, headline: row.headline, summary: row.summary, location: row.location, ...lists };
}

/** Accepts YYYY, YYYY-MM or YYYY-MM-DD. Anything looser is dropped rather than guessed. */
export function toIsoDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = value.trim().match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2] ?? "1");
  const day = Number(match[3] ?? "1");
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function dateRange(entry: {
  startDate: string | null;
  endDate: string | null;
  startDatePrecision?: string | null;
  endDatePrecision?: string | null;
}) {
  const startDate = toIsoDate(entry.startDate);
  const endDate = toIsoDate(entry.endDate);
  return {
    startDate,
    endDate,
    startDatePrecision: normalizeDatePrecision(entry.startDatePrecision, startDate),
    endDatePrecision: normalizeEndDatePrecision(entry.endDatePrecision, endDate),
  };
}

function label(value: unknown, maxChars?: number) {
  return sanitizeImportedLabel(value, maxChars);
}

function optionalLabel(value: unknown) {
  return label(value) || null;
}

/**
 * Turns the parsed site into a bounded SiteProfile. Every field goes through the same
 * limits and URL rules as a resume import, so site content cannot exceed what a
 * candidate could type into their Livefolio.
 */
export function buildSiteProfile(parsed: ParsedResume): SiteProfile {
  const experiences = parsed.experiences.slice(0, MAX_SECTION_ROWS).flatMap((e) => {
    const company = label(e.company);
    const role = label(e.role);
    if (!company || !role) return [];
    return [{
      company,
      role,
      description: sanitizeImportedLongText(e.description),
      ...dateRange(e),
      location: optionalLabel(e.location),
    }];
  });

  const educations = parsed.education.slice(0, MAX_SECTION_ROWS).flatMap((e) => {
    const institution = label(e.institution);
    const degree = label(e.degree);
    if (!institution || !degree) return [];
    const gpa = label(e.gpa);
    return [{
      institution,
      degree,
      field: optionalLabel(e.field),
      description: gpa ? `GPA: ${gpa}` : null,
      ...dateRange(e),
    }];
  });

  const seenSkills = new Set<string>();
  const skills: SiteProfile["skills"] = [];
  for (const s of parsed.skills) {
    if (skills.length >= MAX_SKILLS) break;
    const name = label(s.name, MAX_SKILL_FIELD_CHARS);
    const key = name.toLowerCase();
    if (!name || seenSkills.has(key)) continue;
    seenSkills.add(key);
    skills.push({
      name,
      category: label(s.category, MAX_SKILL_FIELD_CHARS) || "General",
      level: null,
    });
  }

  const projects = parsed.projects.slice(0, MAX_SITE_PROJECTS).flatMap((p) => {
    const title = label(p.title);
    if (!title) return [];
    return [{
      title,
      description: sanitizeImportedLongText(p.description),
      liveUrl: sanitizeImportedStoredUrl(p.liveUrl, "Project live URL"),
      sourceUrl: sanitizeImportedStoredUrl(p.sourceUrl, "Project source URL"),
      techStack: sanitizeImportedStringList(p.techStack, MAX_TECH_STACK_ITEMS, MAX_TECH_STACK_ITEM_CHARS),
      featured: false,
    }];
  });

  const certifications = parsed.certifications.slice(0, MAX_SECTION_ROWS).flatMap((c) => {
    const name = label(c.name);
    if (!name) return [];
    const issueDate = toIsoDate(c.issueDate);
    return [{
      name,
      issuer: label(c.issuer),
      issueDate,
      issueDatePrecision: normalizeDatePrecision(c.issueDatePrecision, issueDate),
      url: sanitizeImportedStoredUrl(c.url, "Certification URL"),
    }];
  });

  const achievements = parsed.achievements.slice(0, MAX_SECTION_ROWS).flatMap((text) => {
    const title = label(text, MAX_ACHIEVEMENT_TITLE_CHARS);
    return title ? [{ title, date: null }] : [];
  });

  const socialProfiles = parsed.socialProfiles.flatMap((s) => {
    const url = sanitizeImportedStoredUrl(s.url, "Social profile URL");
    const platform = label(s.platform, MAX_SKILL_FIELD_CHARS).toLowerCase();
    if (!url || !platform) return [];
    return [{ platform, url, username: optionalLabel(s.username) }];
  });

  const customSections = parsed.customSections.slice(0, MAX_CUSTOM_SECTIONS).flatMap((section) => {
    const sectionType = label(section.sectionType);
    const sectionLabel = label(section.label);
    const items = sanitizeImportedCustomSectionItems(section.items);
    if (!sectionType || !sectionLabel || items.length === 0) return [];
    return [{ sectionType, label: sectionLabel, items }];
  });

  return {
    name: label(parsed.name),
    headline: label(parsed.headline),
    summary: sanitizeImportedLongText(parsed.summary),
    location: optionalLabel(parsed.contact.location),
    experiences,
    educations,
    skills,
    projects,
    certifications,
    achievements,
    socialProfiles,
    customSections,
  };
}

const SECTION_KEYS = [
  "experiences",
  "educations",
  "skills",
  "projects",
  "articles",
  "certifications",
  "achievements",
  "customSections",
] as const;

type SiteSectionKey = Exclude<(typeof SECTION_KEYS)[number], "articles">;
const SITE_SECTION_KEYS = SECTION_KEYS.filter((key): key is SiteSectionKey => key !== "articles");

export function siteProfileHasDetails(profile: SiteProfile | null | undefined): boolean {
  if (!profile) return false;
  return Boolean(profile.headline || profile.summary)
    || SITE_SECTION_KEYS.some((key) => profile[key].length > 0);
}

/** The name alone does not count: every account starts with one. */
export function snapshotHasDetails(data: ApplicationSnapshotData): boolean {
  return Boolean(data.profile.headline.trim() || data.profile.summary.trim())
    || SECTION_KEYS.some((key) => data[key].length > 0);
}

/**
 * Swaps the Livefolio sections for the site's. Account-owned fields (photo, contact email,
 * Livefolio link) and connected integrations stay, since the site cannot vouch for them.
 */
export function applySiteProfileToSnapshot(
  data: ApplicationSnapshotData,
  profile: SiteProfile,
  siteUrl: string,
): ApplicationSnapshotData {
  const livefolioPlatforms = new Set(data.socialProfiles.map((s) => s.platform.toLowerCase()));
  return {
    ...data,
    profile: {
      ...data.profile,
      // The name is the account's identity, so it stays when the site gives none.
      title: profile.name || data.profile.title,
      headline: profile.headline,
      summary: profile.summary,
      location: profile.location,
      websiteUrl: siteUrl,
    },
    experiences: profile.experiences,
    educations: profile.educations,
    skills: profile.skills,
    projects: profile.projects,
    articles: [],
    certifications: profile.certifications,
    achievements: profile.achievements,
    socialProfiles: [
      ...data.socialProfiles,
      ...profile.socialProfiles
        .filter((s) => !livefolioPlatforms.has(s.platform))
        .map((s) => ({ ...s, cachedStats: null })),
    ],
    customSections: profile.customSections,
  };
}