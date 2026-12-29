import type { PortfolioData } from "@/features/templates/types";
import type { SiteProfile } from "./site-profile";

const MAX_GITHUB_REPOS = 6;

/** True for a repository under the owner's connected GitHub account. */
function isOwnRepo(url: string, githubUser: string): boolean {
  if (!githubUser) return false;
  try {
    const u = new URL(url);
    return (
      /(^|\.)github\.com$/i.test(u.hostname) &&
      u.pathname.split("/")[1]?.toLowerCase() === githubUser
    );
  } catch {
    return false;
  }
}

/**
 * Template data for a Livefolio whose primary portfolio is a connected site: the details read
 * from the site, plus what the owner connected on Livefolio (LinkedIn, GitHub and its repos,
 * imported articles). Other Livefolio sections stay out.
 */
export function buildPrimarySiteTemplateData({
  base,
  site,
  fallbackName,
  importedArticleIds,
}: {
  /** The full Livefolio data; only the integration parts are taken from it. */
  base: PortfolioData;
  site: SiteProfile | null;
  fallbackName: string;
  importedArticleIds: ReadonlySet<string>;
}): PortfolioData {
  const github = base.socialProfiles.find((p) => p.platform.toLowerCase() === "github");
  const githubUser = (
    github?.username || github?.url.match(/github\.com\/([^/?#]+)/i)?.[1] || ""
  ).toLowerCase();

  const siteProjects = (site?.projects ?? []).map((p, i) => ({
    id: `site-project-${i}`,
    title: p.title,
    description: p.description,
    imageUrl: null,
    liveUrl: p.liveUrl,
    sourceUrl: p.sourceUrl,
    techStack: p.techStack,
    featured: p.featured,
    githubStars: null,
    githubForks: null,
    language: null,
  }));
  const siteProjectUrls = new Set(siteProjects.map((p) => p.sourceUrl).filter(Boolean));
  const repos = base.projects
    .filter(
      (p) =>
        p.sourceUrl &&
        !siteProjectUrls.has(p.sourceUrl) &&
        (p.githubStars !== null || isOwnRepo(p.sourceUrl, githubUser)),
    )
    .slice(0, MAX_GITHUB_REPOS)
    .map((p) => ({ ...p, imageUrl: null, featured: false }));

  const socialProfiles = [...base.socialProfiles];
  const addProfile = (platform: string, url: string, username: string | null) => {
    if (!/^https?:\/\//i.test(url)) return;
    if (socialProfiles.some((p) => p.platform.toLowerCase() === platform.toLowerCase())) return;
    socialProfiles.push({ platform, url, username, cachedStats: null });
  };
  if (base.linkedin) addProfile("linkedin", base.linkedin.profileUrl, null);
  for (const p of site?.socialProfiles ?? []) addProfile(p.platform, p.url, p.username);

  return {
    portfolio: {
      title: site?.name || fallbackName,
      headline: site?.headline ?? "",
      summary: site?.summary ?? "",
      avatarUrl: base.portfolio.avatarUrl,
      profileImageUrl: base.portfolio.profileImageUrl,
      contactEmail: null,
      phone: null,
      location: site?.location ?? null,
      websiteUrl: null,
      customization: { navbar: { enabled: false } },
    },
    experiences: (site?.experiences ?? []).map((e, i) => ({ id: `site-exp-${i}`, ...e })),
    educations: (site?.educations ?? []).map((e, i) => ({
      id: `site-edu-${i}`,
      institution: e.institution,
      degree: e.degree,
      field: e.field,
      startDate: e.startDate,
      endDate: e.endDate,
      startDatePrecision: e.startDatePrecision ?? null,
      endDatePrecision: e.endDatePrecision ?? null,
      gpa: null,
    })),
    skills: (site?.skills ?? []).map((s, i) => ({ id: `site-skill-${i}`, ...s })),
    projects: [...siteProjects, ...repos],
    articles: base.articles.filter((a) => importedArticleIds.has(a.id)),
    socialProfiles,
    certifications: (site?.certifications ?? []).map((c, i) => ({ id: `site-cert-${i}`, ...c })),
    achievements: (site?.achievements ?? []).map((a, i) => ({ id: `site-ach-${i}`, ...a })),
    customSections: (site?.customSections ?? []).map((cs, i) => ({
      id: `site-section-${i}`,
      sectionType: cs.sectionType,
      label: cs.label,
      items: cs.items,
    })),
    livePreviewProjectIds: [],
    linkedin: base.linkedin ?? null,
  };
}
