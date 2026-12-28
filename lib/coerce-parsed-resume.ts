import type { SectionKey } from "@/features/templates/section-labels";
import { normalizeDescription } from "@/lib/description";
import {
  MAX_ACHIEVEMENT_TITLE_CHARS,
  MAX_CUSTOM_ITEM_FIELDS,
  MAX_CUSTOM_JSON_DEPTH,
  MAX_CUSTOM_SECTION_ITEMS,
  MAX_CUSTOM_SECTIONS,
  MAX_LONG_TEXT_CHARS,
  MAX_SECTION_ROWS,
  MAX_SHORT_LABEL_CHARS,
  MAX_SKILL_FIELD_CHARS,
  MAX_SKILLS,
  MAX_TECH_STACK_ITEM_CHARS,
  MAX_TECH_STACK_ITEMS,
  normalizeOptionalEmail,
  normalizeOptionalPhone,
  sanitizeImportedStoredUrl,
} from "@/lib/content-policy";
import { stripBulletPrefix } from "@/lib/text";
import {
  isDatePrecision,
  PRESENT as PRESENT_PRECISION,
  type DatePrecision,
  type EndDatePrecision,
} from "@/lib/portfolio-date";

const SECTION_LABEL_KEYS = [
  "about",
  "projects",
  "experience",
  "education",
  "skills",
  "certifications",
  "achievements",
  "articles",
] as const satisfies readonly SectionKey[];

const SCHEMA_PLATFORMS = new Set([
  "github",
  "linkedin",
  "twitter",
  "instagram",
  "medium",
  "dribbble",
  "leetcode",
  "unknown",
]);

const MONTH_TO_NUM: Record<string, string> = {
  jan: "01",
  january: "01",
  feb: "02",
  february: "02",
  mar: "03",
  march: "03",
  apr: "04",
  april: "04",
  may: "05",
  jun: "06",
  june: "06",
  jul: "07",
  july: "07",
  aug: "08",
  august: "08",
  sep: "09",
  sept: "09",
  september: "09",
  oct: "10",
  october: "10",
  nov: "11",
  november: "11",
  dec: "12",
  december: "12",
};

const PRESENT = /^(present|current|currently|now|ongoing|till date|to date|till now|to present)$/i;

export type CoercedResume = {
  name: string;
  headline: string;
  summary: string;
  contact: {
    email: string | null;
    phone: string | null;
    websiteUrl: string | null;
    location: string | null;
  };
  socialProfiles: Array<{
    platform:
      | "github"
      | "linkedin"
      | "twitter"
      | "instagram"
      | "medium"
      | "dribbble"
      | "leetcode"
      | "unknown";
    url: string | null;
    username: string | null;
  }>;
  experiences: Array<{
    company: string;
    role: string;
    description: string;
    startDate: string | null;
    endDate: string | null;
    startDatePrecision: DatePrecision | null;
    endDatePrecision: EndDatePrecision | null;
    location: string | null;
  }>;
  education: Array<{
    institution: string;
    degree: string;
    field: string | null;
    startDate: string | null;
    endDate: string | null;
    startDatePrecision: DatePrecision | null;
    endDatePrecision: EndDatePrecision | null;
    gpa: string | null;
  }>;
  skills: Array<{ name: string; category: string }>;
  projects: Array<{
    title: string;
    description: string;
    techStack: string[];
    liveUrl: string | null;
    sourceUrl: string | null;
  }>;
  achievements: string[];
  certifications: Array<{
    name: string;
    issuer: string;
    issueDate: string | null;
    issueDatePrecision: DatePrecision | null;
    url: string | null;
  }>;
  sectionLabels?: Partial<Record<(typeof SECTION_LABEL_KEYS)[number], string>>;
  customSections: Array<{
    sectionType: string;
    label: string;
    items: Record<string, unknown>[];
  }>;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown, fallback = ""): string {
  if (value == null) return fallback;
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return fallback;
}

function clip(value: string, maxChars: number): string {
  const trimmed = value.trim();
  return trimmed.length > maxChars ? trimmed.slice(0, maxChars) : trimmed;
}

function label(value: unknown, maxChars = MAX_SHORT_LABEL_CHARS): string {
  return clip(asString(value), maxChars);
}

function longText(value: unknown): string {
  return clip(asString(value), MAX_LONG_TEXT_CHARS);
}

function emptyToNull(value: unknown): string | null {
  const text = asString(value).trim();
  if (!text || /^unknown$/i.test(text)) return null;
  return text;
}

function optionalLabel(value: unknown, maxChars = MAX_SHORT_LABEL_CHARS): string | null {
  const text = emptyToNull(value);
  return text ? clip(text, maxChars) : null;
}

function monthToNum(month: string): string | null {
  return MONTH_TO_NUM[month.toLowerCase()] ?? null;
}

function isoDate(year: string, month: string, day: string): string | null {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (!Number.isInteger(y) || y < 1900 || y > 2100) return null;
  if (!Number.isInteger(m) || m < 1 || m > 12) return null;
  if (!Number.isInteger(d) || d < 1 || d > 31) return null;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

type CoercedDate = { date: string | null; precision: DatePrecision | null };

function dated(date: string | null, precision: DatePrecision | null): CoercedDate {
  return date ? { date, precision } : { date: null, precision: null };
}

function precisionFromIso(date: string, explicit: unknown): DatePrecision {
  if (isDatePrecision(explicit)) return explicit;
  if (date.endsWith("-01-01")) return "year";
  if (date.endsWith("-01")) return "month";
  return "day";
}

/** Year-only values use January 1 and precision "year" so every screen can show the year alone. */
export function coerceResumeDateInfo(value: unknown, explicitPrecision?: unknown): CoercedDate {
  if (value == null) return { date: null, precision: null };
  if (typeof value === "number" && Number.isInteger(value) && value >= 1900 && value <= 2100) {
    return dated(isoDate(String(value), "01", "01"), "year");
  }
  const raw = asString(value).trim();
  if (!raw || PRESENT.test(raw)) return { date: null, precision: null };

  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
  if (iso) {
    const date = isoDate(iso[1]!, iso[2]!, iso[3]!);
    return dated(date, date ? precisionFromIso(date, explicitPrecision) : null);
  }

  const yearMonth = raw.match(/^(\d{4})[-/.](\d{1,2})$/);
  if (yearMonth) {
    return dated(isoDate(yearMonth[1]!, yearMonth[2]!.padStart(2, "0"), "01"), "month");
  }

  const monthYearNumeric = raw.match(/^(\d{1,2})[-/.](\d{4})$/);
  if (monthYearNumeric) {
    return dated(
      isoDate(monthYearNumeric[2]!, monthYearNumeric[1]!.padStart(2, "0"), "01"),
      "month",
    );
  }

  const mdy = raw.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (mdy) {
    return dated(isoDate(mdy[3]!, mdy[1]!.padStart(2, "0"), mdy[2]!.padStart(2, "0")), "day");
  }

  const yearOnly = raw.match(/^(\d{4})$/);
  if (yearOnly) return dated(isoDate(yearOnly[1]!, "01", "01"), "year");

  const namedMonthYear = raw.match(/^([A-Za-z]+)\.?,?\s+(\d{4})$/);
  if (namedMonthYear) {
    const month = monthToNum(namedMonthYear[1]!);
    return dated(month ? isoDate(namedMonthYear[2]!, month, "01") : null, "month");
  }

  const yearNamedMonth = raw.match(/^(\d{4}),?\s+([A-Za-z]+)\.?$/);
  if (yearNamedMonth) {
    const month = monthToNum(yearNamedMonth[2]!);
    return dated(month ? isoDate(yearNamedMonth[1]!, month, "01") : null, "month");
  }

  const namedDay = raw.match(/^([A-Za-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/);
  if (namedDay) {
    const month = monthToNum(namedDay[1]!);
    return dated(month ? isoDate(namedDay[3]!, month, namedDay[2]!.padStart(2, "0")) : null, "day");
  }

  const dayNamed = raw.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\.?,?\s+(\d{4})$/);
  if (dayNamed) {
    const month = monthToNum(dayNamed[2]!);
    return dated(month ? isoDate(dayNamed[3]!, month, dayNamed[1]!.padStart(2, "0")) : null, "day");
  }

  return { date: null, precision: null };
}

export function coerceResumeDate(value: unknown): string | null {
  return coerceResumeDateInfo(value).date;
}

function coerceDateRange(value: unknown): {
  startDate: string | null;
  endDate: string | null;
  startDatePrecision: DatePrecision | null;
  endDatePrecision: EndDatePrecision | null;
} {
  const raw = asString(value).trim();
  if (!raw) {
    return { startDate: null, endDate: null, startDatePrecision: null, endDatePrecision: null };
  }
  const parts = raw.split(/\s+(?:to|–|—|-|till|until)\s+/i);
  if (parts.length >= 2) {
    const endPart = parts[parts.length - 1]!.trim();
    const start = coerceResumeDateInfo(parts[0]);
    const end = coerceEndDateInfo(endPart);
    return {
      startDate: start.date,
      endDate: end.date,
      startDatePrecision: start.precision,
      endDatePrecision: end.precision,
    };
  }
  const start = coerceResumeDateInfo(raw);
  return {
    startDate: start.date,
    endDate: null,
    startDatePrecision: start.precision,
    endDatePrecision: null,
  };
}

function pickDate(
  primary: unknown,
  explicitPrecision: unknown,
  fallback: CoercedDate,
): CoercedDate {
  const parsed = coerceResumeDateInfo(primary, explicitPrecision);
  return parsed.date ? parsed : fallback;
}

type CoercedEndDate = { date: string | null; precision: EndDatePrecision | null };

function coerceEndDateInfo(value: unknown, explicitPrecision?: unknown): CoercedEndDate {
  const raw = typeof value === "string" ? value.trim() : "";
  if (PRESENT.test(raw) || explicitPrecision === PRESENT_PRECISION) {
    return { date: null, precision: PRESENT_PRECISION };
  }
  return coerceResumeDateInfo(value, explicitPrecision);
}

/** "Present" only when the resume says the entry is ongoing; a missing end date stays empty. */
function pickEndDate(
  entry: Record<string, unknown>,
  fallback: CoercedEndDate,
): CoercedEndDate {
  const parsed = coerceEndDateInfo(entry.endDate ?? entry.end ?? entry.to, entry.endDatePrecision);
  if (parsed.date || parsed.precision === PRESENT_PRECISION) return parsed;
  if (fallback.date || fallback.precision === PRESENT_PRECISION) return fallback;
  const ongoing = entry.current ?? entry.isCurrent ?? entry.ongoing ?? entry.present;
  if (ongoing === true || (typeof ongoing === "string" && /^(true|yes)$/i.test(ongoing.trim()))) {
    return { date: null, precision: PRESENT_PRECISION };
  }
  return { date: null, precision: null };
}

function coerceUrl(value: unknown): string | null {
  const raw = emptyToNull(value);
  if (!raw) return null;
  const upgraded = raw.replace(/^http:\/\//i, "https://");
  return sanitizeImportedStoredUrl(upgraded, "URL");
}

function coerceEmail(value: unknown): string | null {
  try {
    return normalizeOptionalEmail(emptyToNull(value), "Email");
  } catch {
    return null;
  }
}

function coercePhone(value: unknown): string | null {
  const raw = emptyToNull(value);
  if (!raw) return null;
  const withoutExtension = raw.replace(/\s*(?:ext\.?|x|extension)\s*\d+\s*$/i, "").trim();
  try {
    return normalizeOptionalPhone(withoutExtension, "Phone");
  } catch {
    const digits = withoutExtension.replace(/\D/g, "");
    if (digits.length < 7) return null;
    const candidate = withoutExtension.trim().startsWith("+") ? `+${digits}` : digits;
    try {
      return normalizeOptionalPhone(candidate, "Phone");
    } catch {
      return null;
    }
  }
}

function inferFallbackRole(headline: string, summary: string): string {
  if (headline.trim()) return headline.trim();
  const firstLine = summary.split("\n").map((line) => line.trim()).find(Boolean) ?? "";
  const withYears = firstLine.match(/^(.+?)\s+with\s+\d/i);
  if (withYears?.[1] && withYears[1].trim().length <= 80) return withYears[1].trim();
  if (firstLine.length > 0 && firstLine.length <= 80) return firstLine;
  return "Professional";
}

function inferFallbackCompany(role: string): string {
  if (/\b(freelance|contract|consultant|self[- ]?employed)\b/i.test(role)) {
    return "Independent";
  }
  return "Organization not listed";
}

function collectSkills(value: unknown, category = "General"): Array<{ name: string; category: string }> {
  if (value == null) return [];
  if (typeof value === "string") {
    return value
      .split(/[,;|]|\n+/)
      .map((part) => part.trim())
      .filter(Boolean)
      .map((name) => ({ name: clip(name, MAX_SKILL_FIELD_CHARS), category: clip(category, MAX_SKILL_FIELD_CHARS) || "General" }));
  }
  if (Array.isArray(value)) {
    return value.flatMap((item) => collectSkills(item, category));
  }
  const record = asRecord(value);
  if (!record) return [];
  const name = asString(record.name ?? record.skill ?? record.title).trim();
  if (name) {
    return [{
      name: clip(name, MAX_SKILL_FIELD_CHARS),
      category: clip(asString(record.category ?? record.group ?? category) || "General", MAX_SKILL_FIELD_CHARS) || "General",
    }];
  }
  const nestedCategory = asString(record.category ?? record.group).trim();
  const nestedItems = record.items ?? record.skills ?? record.values ?? record.list ?? record.entries;
  if (nestedItems != null) {
    return collectSkills(nestedItems, nestedCategory || category);
  }
  const grouped: Array<{ name: string; category: string }> = [];
  for (const [group, items] of Object.entries(record)) {
    grouped.push(...collectSkills(items, group));
  }
  return grouped;
}

function resolveSkills(raw: Record<string, unknown>): Array<{ name: string; category: string }> {
  const direct = raw.skills ?? raw.skill ?? raw.coreCompetencies ?? raw.competencies;
  if (direct != null) return collectSkills(direct);
  for (const key of ["technicalSkills", "technical_skills", "tools", "technologies", "expertise"]) {
    if (raw[key] != null) return collectSkills(raw[key]);
  }
  return [];
}

function techStack(value: unknown): string[] {
  const parts = Array.isArray(value)
    ? value.flatMap((item) => asString(item).split(/[,;|]/))
    : asString(value).split(/[,;|]/);
  return parts
    .map((item) => clip(item, MAX_TECH_STACK_ITEM_CHARS))
    .filter(Boolean)
    .slice(0, MAX_TECH_STACK_ITEMS);
}

function coerceCustomValue(value: unknown, depth: number): unknown {
  if (value == null) return null;
  if (typeof value === "string") return clip(value, MAX_LONG_TEXT_CHARS);
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value;
  if (depth >= MAX_CUSTOM_JSON_DEPTH) return clip(asString(value) || JSON.stringify(value), MAX_LONG_TEXT_CHARS);
  if (Array.isArray(value)) {
    return value.slice(0, MAX_CUSTOM_SECTION_ITEMS).map((item) => coerceCustomValue(item, depth + 1));
  }
  const record = asRecord(value);
  if (!record) return clip(String(value), MAX_LONG_TEXT_CHARS);
  const entries = Object.entries(record).slice(0, MAX_CUSTOM_ITEM_FIELDS);
  return Object.fromEntries(
    entries.map(([key, nested]) => [clip(key, MAX_SHORT_LABEL_CHARS) || "value", coerceCustomValue(nested, depth + 1)]),
  );
}

const KNOWN_RESUME_KEYS = new Set([
  "name",
  "fullName",
  "full_name",
  "candidateName",
  "headline",
  "title",
  "jobTitle",
  "targetRole",
  "currentRole",
  "summary",
  "profile",
  "objective",
  "about",
  "contact",
  "email",
  "phone",
  "mobile",
  "website",
  "websiteUrl",
  "location",
  "address",
  "socialProfiles",
  "social_profiles",
  "socials",
  "experiences",
  "workExperience",
  "work_experience",
  "employment",
  "jobs",
  "jobHistory",
  "education",
  "educations",
  "academic",
  "academics",
  "skills",
  "projects",
  "achievements",
  "accomplishments",
  "awards",
  "certifications",
  "certification",
  "certs",
  "customSections",
  "custom_sections",
  "sectionLabels",
  "section_labels",
]);

function sectionTypeFrom(value: string): string {
  const slug = value
    .trim()
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, MAX_SHORT_LABEL_CHARS);
  return slug || "custom";
}

function labelFromKey(key: string): string {
  const spaced = key
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim();
  if (!spaced) return "Additional information";
  return label(spaced.charAt(0).toUpperCase() + spaced.slice(1));
}

function leftoverCustomItems(value: unknown): Record<string, unknown>[] {
  if (value == null) return [];
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    const text = clip(String(value), MAX_LONG_TEXT_CHARS);
    return text ? [{ title: text }] : [];
  }
  if (Array.isArray(value)) return coerceCustomItems(value);
  const record = asRecord(value);
  if (!record) return [];
  if (Array.isArray(record.items) || Array.isArray(record.entries) || Array.isArray(record.values)) {
    return coerceCustomItems(record.items ?? record.entries ?? record.values);
  }
  const coerced = coerceCustomValue(record, 1);
  if (coerced && typeof coerced === "object" && !Array.isArray(coerced) && Object.keys(coerced).length > 0) {
    return [coerced as Record<string, unknown>];
  }
  return [];
}

function coerceCustomItems(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) {
    if (typeof value === "string" && value.trim()) return [{ title: clip(value, MAX_LONG_TEXT_CHARS) }];
    return [];
  }
  const items: Record<string, unknown>[] = [];
  for (const entry of value.slice(0, MAX_CUSTOM_SECTION_ITEMS)) {
    if (typeof entry === "string") {
      if (entry.trim()) items.push({ title: clip(entry, MAX_LONG_TEXT_CHARS) });
      continue;
    }
    const record = asRecord(entry);
    if (!record) continue;
    const coerced = coerceCustomValue(record, 1);
    if (coerced && typeof coerced === "object" && !Array.isArray(coerced)) {
      items.push(coerced as Record<string, unknown>);
    }
  }
  return items;
}

function isWorkExperienceSection(section: { sectionType: string; label: string }): boolean {
  return /\b(work|experience|employment|career|position|professional)\b/i.test(
    `${section.sectionType} ${section.label}`,
  );
}

function isEducationSection(section: { sectionType: string; label: string }): boolean {
  return /\b(education|academic|qualification|schooling|degree)\b/i.test(
    `${section.sectionType} ${section.label}`,
  );
}

function isSkillsSection(section: { sectionType: string; label: string }): boolean {
  return /\b(skill|competenc|expertise|proficien|technical|tool)\b/i.test(
    `${section.sectionType} ${section.label}`,
  );
}

function isCertificationSection(section: { sectionType: string; label: string }): boolean {
  return /\b(certif|licen[cs]e|credential|accredit)/i.test(`${section.sectionType} ${section.label}`);
}

function isProjectSection(section: { sectionType: string; label: string }): boolean {
  return /\b(project|portfolio|case stud)/i.test(`${section.sectionType} ${section.label}`);
}

function experienceKey(company: string, role: string): string {
  return `${company.trim().toLowerCase()}|${role.trim().toLowerCase()}`;
}

function coercePlatform(value: unknown): CoercedResume["socialProfiles"][number]["platform"] {
  const platform = asString(value).trim().toLowerCase();
  if (platform === "x" || platform === "twitter.com") return "twitter";
  if (SCHEMA_PLATFORMS.has(platform)) {
    return platform as CoercedResume["socialProfiles"][number]["platform"];
  }
  return "unknown";
}

/**
 * Map messy model output onto the stored resume shape.
 * Alternate keys, loose dates, and mixed field types are accepted here.
 */
export function coerceParsedResume(raw: unknown): CoercedResume {
  const source = asRecord(raw);
  if (!source) {
    throw new Error("Resume parser returned an unreadable result");
  }
  const headline = label(source.headline ?? source.title ?? source.jobTitle ?? source.targetRole ?? source.currentRole);
  const summary = longText(source.summary ?? source.profile ?? source.objective ?? source.about);
  const roleFallback = { headline, summary };

  let experienceRaw: unknown[] = Array.isArray(source.experiences) ? source.experiences : [];
  if (experienceRaw.length === 0) {
    const alt = source.workExperience ?? source.work_experience ?? source.employment ?? source.jobs ?? source.jobHistory;
    if (Array.isArray(alt)) experienceRaw = alt;
  }

  const experiences: CoercedResume["experiences"] = [];
  for (const item of experienceRaw.slice(0, MAX_SECTION_ROWS)) {
    const entry = asRecord(item) ?? {};
    let company = label(entry.company ?? entry.employer ?? entry.organization ?? entry.org ?? entry.client);
    let role = label(entry.role ?? entry.title ?? entry.position ?? entry.jobTitle ?? entry.job_title ?? entry.designation);
    if (!company && !role) continue;
    if (!company) company = inferFallbackCompany(role);
    if (!role) role = inferFallbackRole(roleFallback.headline, roleFallback.summary);
    const ranged = coerceDateRange(entry.date ?? entry.dates ?? entry.period ?? entry.duration ?? entry.tenure);
    const start = pickDate(
      entry.startDate ?? entry.start ?? entry.from,
      entry.startDatePrecision,
      { date: ranged.startDate, precision: ranged.startDatePrecision },
    );
    const end = pickEndDate(entry, { date: ranged.endDate, precision: ranged.endDatePrecision });
    experiences.push({
      company,
      role,
      description: longText(normalizeDescription(
        entry.description ?? entry.summary ?? entry.highlights ?? entry.responsibilities ?? entry.details,
      )),
      startDate: start.date,
      endDate: end.date,
      startDatePrecision: start.precision,
      endDatePrecision: end.precision,
      location: optionalLabel(entry.location),
    });
  }

  let educationRaw: unknown[] = Array.isArray(source.education) ? source.education : [];
  if (educationRaw.length === 0) {
    const alt = source.educations ?? source.academic ?? source.academics;
    if (Array.isArray(alt)) educationRaw = alt;
  }
  const education: CoercedResume["education"] = [];
  for (const item of educationRaw.slice(0, MAX_SECTION_ROWS)) {
    const entry = asRecord(item) ?? {};
    const institution = label(entry.institution ?? entry.school ?? entry.university ?? entry.college ?? entry.academy);
    const degree = label(entry.degree ?? entry.qualification ?? entry.program ?? entry.credential ?? entry.level);
    const field = optionalLabel(entry.field ?? entry.major ?? entry.specialization ?? entry.concentration ?? entry.stream);
    if (!institution && !degree && !field) continue;
    const ranged = coerceDateRange(entry.date ?? entry.dates ?? entry.period);
    const yearOnly = coerceResumeDateInfo(entry.year);
    const start = pickDate(
      entry.startDate ?? entry.start ?? entry.from,
      entry.startDatePrecision,
      { date: ranged.startDate, precision: ranged.startDatePrecision },
    );
    const end = pickEndDate(
      entry,
      ranged.endDate || ranged.endDatePrecision
        ? { date: ranged.endDate, precision: ranged.endDatePrecision }
        : yearOnly,
    );
    education.push({
      institution: institution || degree || field || "Institution",
      degree: degree || field || "Program",
      field: field && field !== degree ? field : null,
      startDate: start.date,
      endDate: end.date,
      startDatePrecision: start.precision,
      endDatePrecision: end.precision,
      gpa: optionalLabel(entry.gpa ?? entry.grade ?? entry.percentage ?? entry.score),
    });
  }

  const seenSkills = new Set<string>();
  const skills = resolveSkills(source)
    .filter((skill) => {
      const key = skill.name.trim().toLowerCase();
      if (!key || seenSkills.has(key)) return false;
      seenSkills.add(key);
      return true;
    })
    .slice(0, MAX_SKILLS);

  const projects: CoercedResume["projects"] = [];
  const projectRaw = Array.isArray(source.projects) ? source.projects : [];
  for (const item of projectRaw.slice(0, MAX_SECTION_ROWS)) {
    const entry = asRecord(item) ?? {};
    const title = label(entry.title ?? entry.name);
    if (!title) continue;
    projects.push({
      title,
      description: longText(normalizeDescription(entry.description ?? entry.summary ?? entry.details)),
      techStack: techStack(entry.techStack ?? entry.tech_stack ?? entry.technologies),
      liveUrl: coerceUrl(entry.liveUrl ?? entry.url ?? entry.demo),
      sourceUrl: coerceUrl(entry.sourceUrl ?? entry.repo ?? entry.github),
    });
  }

  const achievementsRaw = source.achievements ?? source.accomplishments ?? source.awards;
  let achievements: string[] = [];
  if (Array.isArray(achievementsRaw)) {
    achievements = achievementsRaw
      .map((item) => {
        if (typeof item === "string") return stripBulletPrefix(item);
        const record = asRecord(item);
        if (!record) return stripBulletPrefix(asString(item));
        return stripBulletPrefix(asString(record.title ?? record.name ?? record.description ?? record.achievement));
      })
      .filter((text) => text.trim())
      .map((text) => clip(text, MAX_ACHIEVEMENT_TITLE_CHARS));
  } else if (typeof achievementsRaw === "string") {
    achievements = achievementsRaw.split(/\n+/).map(stripBulletPrefix).filter(Boolean)
      .map((text) => clip(text, MAX_ACHIEVEMENT_TITLE_CHARS));
  }
  achievements = achievements.slice(0, MAX_SECTION_ROWS);

  let certRaw: unknown[] = Array.isArray(source.certifications) ? source.certifications : [];
  if (certRaw.length === 0) {
    const alt = source.certification ?? source.certs;
    if (Array.isArray(alt)) certRaw = alt;
  }
  const certifications: CoercedResume["certifications"] = [];
  for (const item of certRaw.slice(0, MAX_SECTION_ROWS)) {
    const entry = asRecord(item) ?? {};
    const name = label(entry.name ?? entry.title);
    if (!name) continue;
    const issued = coerceResumeDateInfo(
      entry.issueDate ?? entry.date ?? entry.year,
      entry.issueDatePrecision,
    );
    certifications.push({
      name,
      issuer: label(entry.issuer ?? entry.organization ?? entry.org ?? ""),
      issueDate: issued.date,
      issueDatePrecision: issued.precision,
      url: coerceUrl(entry.url),
    });
  }

  const customSections: CoercedResume["customSections"] = [];
  const seenExperience = new Set(experiences.map((item) => experienceKey(item.company, item.role)));
  const seenEducation = new Set(
    education.map((item) => `${item.institution.trim().toLowerCase()}|${item.degree.trim().toLowerCase()}`),
  );
  const seenCerts = new Set(certifications.map((item) => item.name.trim().toLowerCase()));
  const seenProjects = new Set(projects.map((item) => item.title.trim().toLowerCase()));

  const customRaw = Array.isArray(source.customSections)
    ? source.customSections
    : Array.isArray(source.custom_sections)
      ? source.custom_sections
      : [];

  for (const item of customRaw) {
    const section = asRecord(item);
    if (!section) continue;
    const sectionLabel = label(
      section.label ?? section.title ?? section.name ?? section.sectionType ?? section.section_type ?? section.type,
    );
    const sectionType =
      label(section.sectionType ?? section.section_type ?? section.type) || sectionTypeFrom(sectionLabel);
    if (!sectionLabel) continue;
    let items = coerceCustomItems(section.items ?? section.entries ?? section.values);
    if (items.length === 0) {
      const leftover = { ...section };
      for (const key of ["sectionType", "section_type", "type", "label", "title", "name", "items", "entries", "values"]) {
        delete leftover[key];
      }
      items = leftoverCustomItems(leftover);
    }
    if (items.length === 0) continue;
    const meta = { sectionType, label: sectionLabel };

    if (isWorkExperienceSection(meta)) {
      for (const entry of items) {
        let company = label(entry.company ?? entry.employer ?? entry.organization ?? entry.title ?? entry.name);
        let role = label(entry.role ?? entry.position ?? entry.jobTitle ?? entry.job_title ?? entry.designation);
        if (!company && !role) continue;
        if (!company) company = inferFallbackCompany(role);
        if (!role) role = inferFallbackRole(roleFallback.headline, roleFallback.summary);
        const key = experienceKey(company, role);
        if (seenExperience.has(key) || experiences.length >= MAX_SECTION_ROWS) continue;
        const ranged = coerceDateRange(entry.date ?? entry.dates ?? entry.period ?? entry.duration ?? entry.tenure);
        const start = pickDate(
          entry.startDate ?? entry.start ?? entry.from,
          entry.startDatePrecision,
          { date: ranged.startDate, precision: ranged.startDatePrecision },
        );
        const end = pickEndDate(entry, { date: ranged.endDate, precision: ranged.endDatePrecision });
        experiences.push({
          company,
          role,
          description: longText(normalizeDescription(entry.description ?? entry.summary ?? entry.details ?? entry.highlights)),
          startDate: start.date,
          endDate: end.date,
          startDatePrecision: start.precision,
          endDatePrecision: end.precision,
          location: optionalLabel(entry.location),
        });
        seenExperience.add(key);
      }
      continue;
    }

    if (isEducationSection(meta)) {
      for (const entry of items) {
        const institution = label(entry.institution ?? entry.school ?? entry.university ?? entry.title ?? entry.name);
        const degree = label(entry.degree ?? entry.qualification ?? entry.program ?? entry.credential);
        const field = optionalLabel(entry.field ?? entry.major ?? entry.specialization ?? entry.stream);
        if (!institution && !degree && !field) continue;
        const key = `${(institution || degree || field || "").toLowerCase()}|${(degree || field || "program").toLowerCase()}`;
        if (seenEducation.has(key) || education.length >= MAX_SECTION_ROWS) continue;
        const ranged = coerceDateRange(entry.date ?? entry.dates ?? entry.period);
        const yearOnly = coerceResumeDateInfo(entry.year);
        const start = pickDate(
          entry.startDate ?? entry.start ?? entry.from,
          entry.startDatePrecision,
          { date: ranged.startDate, precision: ranged.startDatePrecision },
        );
        const end = pickEndDate(
          entry,
          ranged.endDate || ranged.endDatePrecision
            ? { date: ranged.endDate, precision: ranged.endDatePrecision }
            : yearOnly,
        );
        education.push({
          institution: institution || degree || field || "Institution",
          degree: degree || field || "Program",
          field,
          startDate: start.date,
          endDate: end.date,
          startDatePrecision: start.precision,
          endDatePrecision: end.precision,
          gpa: optionalLabel(entry.gpa ?? entry.grade ?? entry.percentage),
        });
        seenEducation.add(key);
      }
      continue;
    }

    if (isSkillsSection(meta)) {
      for (const entry of items) {
        for (const skill of collectSkills(entry, sectionLabel)) {
          const key = skill.name.trim().toLowerCase();
          if (!key || seenSkills.has(key) || skills.length >= MAX_SKILLS) continue;
          seenSkills.add(key);
          skills.push(skill);
        }
      }
      continue;
    }

    if (isCertificationSection(meta)) {
      for (const entry of items) {
        const name = label(entry.name ?? entry.title ?? entry.certification);
        if (!name) continue;
        const key = name.toLowerCase();
        if (seenCerts.has(key) || certifications.length >= MAX_SECTION_ROWS) continue;
        const issued = coerceResumeDateInfo(
          entry.issueDate ?? entry.date ?? entry.year,
          entry.issueDatePrecision,
        );
        certifications.push({
          name,
          issuer: label(entry.issuer ?? entry.organization ?? entry.org ?? ""),
          issueDate: issued.date,
          issueDatePrecision: issued.precision,
          url: coerceUrl(entry.url),
        });
        seenCerts.add(key);
      }
      continue;
    }

    if (isProjectSection(meta)) {
      for (const entry of items) {
        const title = label(entry.title ?? entry.name ?? entry.project);
        if (!title) continue;
        const key = title.toLowerCase();
        if (seenProjects.has(key) || projects.length >= MAX_SECTION_ROWS) continue;
        projects.push({
          title,
          description: longText(normalizeDescription(entry.description ?? entry.summary ?? entry.details)),
          techStack: techStack(entry.techStack ?? entry.tech_stack ?? entry.technologies),
          liveUrl: coerceUrl(entry.liveUrl ?? entry.url),
          sourceUrl: coerceUrl(entry.sourceUrl ?? entry.repo),
        });
        seenProjects.add(key);
      }
      continue;
    }

    if (customSections.length < MAX_CUSTOM_SECTIONS) {
      customSections.push({ sectionType, label: sectionLabel, items });
    }
  }

  const seenCustomLabels = new Set(customSections.map((section) => section.label.trim().toLowerCase()));
  for (const [key, value] of Object.entries(source)) {
    if (KNOWN_RESUME_KEYS.has(key) || customSections.length >= MAX_CUSTOM_SECTIONS) continue;
    const sectionLabel = labelFromKey(key);
    if (!sectionLabel || seenCustomLabels.has(sectionLabel.toLowerCase())) continue;
    const items = leftoverCustomItems(value);
    if (items.length === 0) continue;
    customSections.push({
      sectionType: sectionTypeFrom(key),
      label: sectionLabel,
      items,
    });
    seenCustomLabels.add(sectionLabel.toLowerCase());
  }

  const contactRaw = asRecord(source.contact) ?? {};
  const socialRaw = Array.isArray(source.socialProfiles)
    ? source.socialProfiles
    : Array.isArray(source.social_profiles)
      ? source.social_profiles
      : Array.isArray(source.socials)
        ? source.socials
        : [];

  const socialProfiles: CoercedResume["socialProfiles"] = [];
  for (const item of socialRaw.slice(0, MAX_SECTION_ROWS)) {
    const entry = asRecord(item) ?? {};
    const url = coerceUrl(entry.url ?? entry.link);
    const username = optionalLabel(entry.username ?? entry.handle ?? entry.user);
    if (!url && !username) continue;
    socialProfiles.push({
      platform: coercePlatform(entry.platform ?? entry.network),
      url,
      username,
    });
  }

  const labelsRaw = asRecord(source.sectionLabels) ?? asRecord(source.section_labels);
  const sectionLabels: CoercedResume["sectionLabels"] = {};
  if (labelsRaw) {
    for (const key of SECTION_LABEL_KEYS) {
      const value = optionalLabel(labelsRaw[key]);
      if (value) sectionLabels[key] = value;
    }
  }

  return {
    name: label(source.name ?? source.fullName ?? source.full_name ?? source.candidateName),
    headline,
    summary,
    contact: {
      email: coerceEmail(contactRaw.email ?? source.email),
      phone: coercePhone(contactRaw.phone ?? source.phone ?? source.mobile),
      websiteUrl: coerceUrl(
        contactRaw.websiteUrl ?? contactRaw.website ?? contactRaw.url ?? source.website ?? source.websiteUrl,
      ),
      location: optionalLabel(
        contactRaw.location ?? contactRaw.address ?? contactRaw.city ?? source.location ?? source.address,
      ),
    },
    socialProfiles,
    experiences,
    education,
    skills,
    projects,
    achievements,
    certifications,
    customSections,
    ...(Object.keys(sectionLabels).length > 0 ? { sectionLabels } : {}),
  };
}
