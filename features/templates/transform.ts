import type { PortfolioData } from "./types";
import { formatSectionLabel } from "./section-labels";
import { normalizeSocialProfiles } from "@/lib/social-profile";
import { applyHiddenIntegrations } from "@/lib/integration-visibility";
import { resolveArticleSource } from "@/lib/article-source";
import { buildLinkedInShowcase } from "@/lib/linkedin";

export function portfolioToTemplateData(portfolio: any): PortfolioData {
  const data = {
    portfolio: {
      title: portfolio.title ?? "",
      headline: portfolio.headline ?? "",
      summary: portfolio.summary ?? "",
      avatarUrl: portfolio.avatarUrl ?? null,
      profileImageUrl: portfolio.profileImageUrl ?? null,
      contactEmail: portfolio.contactEmail ?? null,
      phone: portfolio.phone ?? null,
      location: portfolio.location ?? null,
      websiteUrl: portfolio.websiteUrl ?? null,
      customization:
        typeof portfolio.customization === "object"
          ? portfolio.customization
          : {},
    },
    experiences: (portfolio.experiences ?? []).map((e: any) => ({
      id: e.id,
      company: e.company,
      role: e.role,
      description: e.description,
      startDate: e.startDate
        ? typeof e.startDate === "string"
          ? e.startDate
          : new Date(e.startDate).toISOString()
        : null,
      endDate: e.endDate
        ? typeof e.endDate === "string"
          ? e.endDate
          : new Date(e.endDate).toISOString()
        : null,
      startDatePrecision: e.startDatePrecision ?? null,
      endDatePrecision: e.endDatePrecision ?? null,
      location: e.location ?? null,
    })),
    educations: (portfolio.educations ?? []).map((e: any) => ({
      id: e.id,
      institution: e.institution,
      degree: e.degree,
      field: e.field ?? null,
      startDate: e.startDate
        ? typeof e.startDate === "string"
          ? e.startDate
          : new Date(e.startDate).toISOString()
        : null,
      endDate: e.endDate
        ? typeof e.endDate === "string"
          ? e.endDate
          : new Date(e.endDate).toISOString()
        : null,
      startDatePrecision: e.startDatePrecision ?? null,
      endDatePrecision: e.endDatePrecision ?? null,
      gpa: e.gpa ?? null,
    })),
    skills: (portfolio.skills ?? []).map((s: any) => ({
      id: s.id,
      name: s.name,
      category: s.category ?? "general",
      level: s.level ?? null,
    })),
    projects: (portfolio.projects ?? []).map((p: any) => ({
      id: p.id,
      title: p.title,
      description: p.description,
      imageUrl: p.imageUrl ?? null,
      liveUrl: p.liveUrl ?? null,
      sourceUrl: p.sourceUrl ?? null,
      techStack: p.techStack ?? [],
      featured: p.featured ?? false,
      githubStars: p.githubStars ?? null,
      githubForks: p.githubForks ?? null,
      language: p.language ?? null,
    })),
    // LinkedIn posts render in the LinkedIn section; hide any legacy mirrored rows.
    articles: (portfolio.articles ?? [])
      .filter((a: { source?: string | null }) => a.source !== "linkedin")
      .map((a: any) => ({
      id: a.id,
      title: a.title,
      description: a.description,
      url: a.url,
      tags: a.tags ?? [],
      publishedAt: a.publishedAt
        ? typeof a.publishedAt === "string"
          ? a.publishedAt
          : new Date(a.publishedAt).toISOString()
        : null,
      readTime: a.readTime ?? null,
      source: a.source ?? null,
    })),
    socialProfiles: normalizeSocialProfiles(
      (portfolio.socialProfiles ?? []).map((s: any) => ({
        platform: s.platform,
        url: s.url,
        username: s.username ?? null,
      })),
    ).map((s) => ({
      platform: s.platform,
      url: s.url,
      username: s.username,
      cachedStats:
        (portfolio.socialProfiles ?? []).find(
          (p: any) => p.platform === s.platform,
        )?.cachedStats ?? null,
    })),
    certifications: (portfolio.certifications ?? []).map((c: any) => ({
      id: c.id,
      name: c.name,
      issuer: c.issuer,
      issueDate: c.issueDate
        ? typeof c.issueDate === "string"
          ? c.issueDate
          : new Date(c.issueDate).toISOString()
        : null,
      issueDatePrecision: c.issueDatePrecision ?? null,
      url: c.url ?? null,
    })),
    achievements: (portfolio.achievements ?? []).map((a: any) => ({
      id: a.id,
      title: a.title,
      date: a.date
        ? typeof a.date === "string"
          ? a.date
          : new Date(a.date).toISOString()
        : null,
      datePrecision: a.datePrecision ?? null,
    })),
    customSections: (portfolio.customSections ?? []).map((cs: any) => ({
      id: cs.id,
      sectionType: cs.sectionType,
      label: typeof cs.label === "string" ? formatSectionLabel(cs.label) : cs.label,
      items: Array.isArray(cs.items) ? cs.items : [],
    })),
    livePreviewProjectIds: Array.isArray(portfolio.livePreviewProjectIds)
      ? portfolio.livePreviewProjectIds
      : [],
    linkedin: buildLinkedInShowcase(portfolio.linkedinImport),
  };

  const articles = data.articles.map((article: PortfolioData["articles"][number]) => ({
    ...article,
    source: resolveArticleSource(
      article.url,
      article.source,
      data.socialProfiles,
    ),
  }));

  const visible = applyHiddenIntegrations({
    customization: data.portfolio.customization,
    socialProfiles: data.socialProfiles,
    articles,
    projects: data.projects,
  });

  return {
    ...data,
    socialProfiles: visible.socialProfiles,
    articles: visible.articles,
    projects: visible.projects,
  };
}
