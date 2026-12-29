import type { PdfExtractionQuality } from "@/lib/pdf-extract";
import { generateOpenRouterResumeText } from "@/lib/openrouter";
import {
  RESUME_PARSER_SYSTEM,
  buildResumeUserMessage,
} from "@/lib/resume-parser-prompt";
import { serializeDescription, type DescriptionNode } from "@/lib/description";
import { normalizeSocialProfiles } from "@/lib/social-profile";
import type { SectionKey } from "@/features/templates/section-labels";
import { coerceParsedResume } from "@/lib/coerce-parsed-resume";
import type { DatePrecision, EndDatePrecision } from "@/lib/portfolio-date";
import {
  parseResumeModel,
  ResumeSchemaError,
  type ParsedResumeModel,
} from "@/lib/parsed-resume-schema";
import {
  normalizeOptionalEmail,
  normalizeOptionalPhone,
  normalizeOptionalStoredUrl,
} from "@/lib/content-policy";

export { ResumeSchemaError };

export interface ParsedCustomSection {
  sectionType: string;
  label: string;
  items: Record<string, unknown>[];
}

export interface ParsedResume {
  name: string;
  headline: string;
  summary: string;
  contact: {
    email: string | null;
    phone: string | null;
    websiteUrl: string | null;
    location: string | null;
  };
  socialProfiles: {
    platform: string;
    url: string | null;
    username: string | null;
  }[];
  experiences: {
    company: string;
    role: string;
    description: string;
    startDate: string | null;
    endDate: string | null;
    startDatePrecision: DatePrecision | null;
    endDatePrecision: EndDatePrecision | null;
    location: string | null;
  }[];
  education: {
    institution: string;
    degree: string;
    field: string | null;
    startDate: string | null;
    endDate: string | null;
    startDatePrecision: DatePrecision | null;
    endDatePrecision: EndDatePrecision | null;
    gpa: string | null;
  }[];
  skills: {
    name: string;
    category: string;
  }[];
  projects: {
    title: string;
    description: string;
    techStack: string[];
    liveUrl: string | null;
    sourceUrl: string | null;
  }[];
  achievements: string[];
  certifications: {
    name: string;
    issuer: string;
    issueDate: string | null;
    issueDatePrecision: DatePrecision | null;
    url: string | null;
  }[];
  customSections: ParsedCustomSection[];
  /** Original resume section headings mapped to canonical keys. */
  sectionLabels?: Partial<Record<SectionKey, string>>;
}

function descriptionToStored(
  value: ParsedResumeModel["experiences"][number]["description"],
): string {
  if (typeof value === "string") return value;
  if (value.every((entry) => typeof entry === "string")) {
    return (value as string[]).join("\n");
  }
  return serializeDescription(value as DescriptionNode[]);
}

function storedUrl(value: string | null, fieldName: string): string | null {
  return normalizeOptionalStoredUrl(value, fieldName);
}

/**
 * Coerce messy model output into the stored resume shape, then validate it.
 * Resume formats stay flexible. Caps and the stored schema still apply.
 */
export function normalizeParsedResume(raw: unknown): ParsedResume {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Resume parser returned an unreadable result");
  }
  const coerced = coerceParsedResume(raw);
  const parsed = parseResumeModel({
    ...coerced,
    experiences: coerced.experiences.map(
      ({ startDatePrecision: _startDatePrecision, endDatePrecision: _endDatePrecision, ...experience }) =>
        experience,
    ),
    education: coerced.education.map(
      ({ startDatePrecision: _startDatePrecision, endDatePrecision: _endDatePrecision, ...education }) =>
        education,
    ),
    certifications: coerced.certifications.map(
      ({ issueDatePrecision: _issueDatePrecision, ...certification }) => certification,
    ),
  });
  const seenSkills = new Set<string>();
  const skills = parsed.skills.filter((skill) => {
    const key = skill.name.trim().toLowerCase();
    if (!key || seenSkills.has(key)) return false;
    seenSkills.add(key);
    return true;
  });

  const sectionLabels = parsed.sectionLabels
    ? Object.fromEntries(
        Object.entries(parsed.sectionLabels).filter(
          (entry): entry is [string, string] => typeof entry[1] === "string",
        ),
      )
    : undefined;

  return {
    name: parsed.name,
    headline: parsed.headline,
    summary: parsed.summary,
    contact: {
      email: normalizeOptionalEmail(parsed.contact.email, "Email"),
      phone: normalizeOptionalPhone(parsed.contact.phone, "Phone"),
      websiteUrl: storedUrl(parsed.contact.websiteUrl, "Website URL"),
      location: parsed.contact.location,
    },
    socialProfiles: normalizeSocialProfiles(
      parsed.socialProfiles.map((profile) => ({
        platform: profile.platform,
        url: storedUrl(profile.url, "Social profile URL"),
        username: profile.username,
      })),
    ),
    experiences: parsed.experiences.map((experience, index) => ({
      company: experience.company,
      role: experience.role,
      description: descriptionToStored(experience.description),
      startDate: experience.startDate,
      endDate: experience.endDate,
      startDatePrecision: coerced.experiences[index]?.startDatePrecision ?? null,
      endDatePrecision: coerced.experiences[index]?.endDatePrecision ?? null,
      location: experience.location,
    })),
    education: parsed.education.map((education, index) => ({
      institution: education.institution,
      degree: education.degree,
      field: education.field,
      startDate: education.startDate,
      endDate: education.endDate,
      startDatePrecision: coerced.education[index]?.startDatePrecision ?? null,
      endDatePrecision: coerced.education[index]?.endDatePrecision ?? null,
      gpa: education.gpa,
    })),
    skills,
    projects: parsed.projects.map((project) => ({
      title: project.title,
      description: descriptionToStored(project.description),
      techStack: project.techStack,
      liveUrl: storedUrl(project.liveUrl, "Project live URL"),
      sourceUrl: storedUrl(project.sourceUrl, "Project source URL"),
    })),
    achievements: parsed.achievements,
    certifications: parsed.certifications.map((certification, index) => ({
      name: certification.name,
      issuer: certification.issuer,
      issueDate: certification.issueDate,
      issueDatePrecision: coerced.certifications[index]?.issueDatePrecision ?? null,
      url: storedUrl(certification.url, "Certification URL"),
    })),
    customSections: parsed.customSections.map((section) => ({
      sectionType: section.sectionType,
      label: section.label,
      items: section.items,
    })),
    ...(sectionLabels && Object.keys(sectionLabels).length > 0
      ? { sectionLabels }
      : {}),
  };
}

export async function structureResumeWithAi(
  rawText: string,
  options?: {
    quality?: PdfExtractionQuality;
    signal?: AbortSignal;
    /** Trusted rules added to the system prompt. Never pass user content here. */
    extraRules?: string;
  },
): Promise<ParsedResume> {
  const text = await generateOpenRouterResumeText(
    buildResumeUserMessage(rawText, options?.quality),
    options?.extraRules ? `${RESUME_PARSER_SYSTEM}\n\n${options.extraRules}` : RESUME_PARSER_SYSTEM,
    { signal: options?.signal },
  );

  const cleaned = text
    .replace(/^```(?:json)?\s*\n?/i, "")
    .replace(/\n?```\s*$/, "")
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const preview =
      cleaned.length > 300 ? `${cleaned.slice(0, 300)}...` : cleaned;
    throw new Error(`Failed to parse OpenRouter response as JSON: ${preview}`);
  }

  return normalizeParsedResume(parsed);
}
