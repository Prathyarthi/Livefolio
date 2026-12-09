import { prisma } from "@/lib/prisma";
import {
  normalizeCompanySocialLinks,
  type CompanySocialLink,
} from "@/features/organization/lib/company-profile";
import { stripRichTextToPlain } from "@/lib/rich-text";

export type PublicCompanyJob = {
  id: string;
  slug: string;
  title: string;
  department: string | null;
  location: string | null;
  employmentType: string | null;
  workplaceType: string | null;
  publishedAt: string | null;
};

export type PublicCompany = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  brandColor: string | null;
  websiteUrl: string | null;
  location: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  industry: string | null;
  productsServices: string | null;
  additionalInfo: string | null;
  socialLinks: CompanySocialLink[];
  verified: boolean;
  jobs: PublicCompanyJob[];
};

export function companyWebsiteHref(websiteUrl: string): string {
  const trimmed = websiteUrl.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function companyWebsiteLabel(websiteUrl: string): string {
  return websiteUrl
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/$/, "");
}

export async function getPublicCompany(
  slug: string,
): Promise<PublicCompany | null> {
  const org = await prisma.organization.findUnique({
    where: { slug },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      logoUrl: true,
      bannerUrl: true,
      brandColor: true,
      websiteUrl: true,
      location: true,
      email: true,
      phone: true,
      address: true,
      industry: true,
      productsServices: true,
      additionalInfo: true,
      socialLinks: true,
      verified: true,
      jobs: {
        where: { status: "published" },
        orderBy: [{ publishedAt: "desc" }, { updatedAt: "desc" }],
        select: {
          id: true,
          slug: true,
          title: true,
          department: true,
          location: true,
          employmentType: true,
          workplaceType: true,
          publishedAt: true,
        },
      },
    },
  });

  if (!org) return null;

  return {
    id: org.id,
    name: org.name,
    slug: org.slug,
    description: org.description,
    logoUrl: org.logoUrl,
    bannerUrl: org.bannerUrl,
    brandColor: org.brandColor,
    websiteUrl: org.websiteUrl,
    location: org.location,
    email: org.email,
    phone: org.phone,
    address: org.address,
    industry: org.industry,
    productsServices: org.productsServices,
    additionalInfo: org.additionalInfo,
    socialLinks: normalizeCompanySocialLinks(org.socialLinks).filter(
      (link) => link.platform && link.url,
    ),
    verified: org.verified,
    jobs: org.jobs.map((job) => ({
      id: job.id,
      slug: job.slug,
      title: job.title,
      department: job.department,
      location: job.location,
      employmentType: job.employmentType,
      workplaceType: job.workplaceType,
      publishedAt: job.publishedAt?.toISOString() ?? null,
    })),
  };
}

export function publicCompanyPlainName(company: PublicCompany): string {
  return stripRichTextToPlain(company.name).trim() || company.slug;
}

export function publicCompanyPlainDescription(
  company: PublicCompany,
): string | null {
  const text = stripRichTextToPlain(company.description ?? "").trim();
  return text || null;
}