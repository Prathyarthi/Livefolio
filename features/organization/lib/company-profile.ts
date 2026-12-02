import { stripRichTextToPlain } from "@/lib/rich-text";

export type CompanySocialLink = {
  platform: string;
  url: string;
};

export type CompanyProfileFields = {
  name?: string | null;
  description?: string | null;
  websiteUrl?: string | null;
  location?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  industry?: string | null;
  productsServices?: string | null;
  additionalInfo?: string | null;
  socialLinks?: unknown;
};

export const COMPANY_INDUSTRIES = [
  "Technology",
  "Artificial Intelligence",
  "Software",
  "Fintech",
  "Healthcare",
  "Education",
  "E-commerce",
  "Media & Entertainment",
  "Manufacturing",
  "Consulting",
  "Consumer",
  "Climate",
  "Other",
] as const;

export const COMPANY_PROFILE_REQUIRED_LABELS = {
  name: "Company name",
  email: "Company email",
  phone: "Company phone",
  websiteUrl: "Company domain / website",
  address: "Company address",
  description: "Company description",
  industry: "Industry",
  productsServices: "Products / services",
  socialLinks: "Social media links",
} as const;

export type CompanyProfileRequiredKey =
  keyof typeof COMPANY_PROFILE_REQUIRED_LABELS;

function hasText(value?: string | null) {
  return Boolean(value && stripRichTextToPlain(value).trim());
}

export function normalizeCompanySocialLinks(
  value: unknown,
): CompanySocialLink[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const platform =
        "platform" in item && typeof item.platform === "string"
          ? item.platform.trim()
          : "";
      const url =
        "url" in item && typeof item.url === "string" ? item.url.trim() : "";
      if (!platform && !url) return null;
      return { platform, url };
    })
    .filter((item): item is CompanySocialLink => item !== null);
}

export function hasCompleteSocialLinks(value: unknown) {
  return normalizeCompanySocialLinks(value).some(
    (link) => Boolean(link.platform) && Boolean(link.url),
  );
}

/** Fields that must be filled before a job can be published. */
export function getCompanyProfileGaps(
  org: CompanyProfileFields,
): CompanyProfileRequiredKey[] {
  const gaps: CompanyProfileRequiredKey[] = [];
  if (!hasText(org.name)) gaps.push("name");
  if (!hasText(org.email)) gaps.push("email");
  if (!hasText(org.phone)) gaps.push("phone");
  if (!hasText(org.websiteUrl)) gaps.push("websiteUrl");
  if (!hasText(org.address)) gaps.push("address");
  if (!hasText(org.description)) gaps.push("description");
  if (!hasText(org.industry)) gaps.push("industry");
  if (!hasText(org.productsServices)) gaps.push("productsServices");
  if (!hasCompleteSocialLinks(org.socialLinks)) gaps.push("socialLinks");
  return gaps;
}

export function isCompanyProfileComplete(org: CompanyProfileFields) {
  return getCompanyProfileGaps(org).length === 0;
}

export function companyProfileGapLabels(org: CompanyProfileFields) {
  return getCompanyProfileGaps(org).map(
    (key) => COMPANY_PROFILE_REQUIRED_LABELS[key],
  );
}

export function companyProfilePublishError(org: CompanyProfileFields) {
  const labels = companyProfileGapLabels(org);
  if (labels.length === 0) return null;
  if (labels.length === 1) {
    return `Add ${labels[0]} in company settings before publishing a job.`;
  }
  const last = labels[labels.length - 1];
  const head = labels.slice(0, -1).join(", ");
  return `Add ${head}, and ${last} in company settings before publishing a job.`;
}

export function emptySocialLink(): CompanySocialLink {
  return { platform: "", url: "" };
}
