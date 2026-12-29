import { prisma } from "@/lib/prisma";
import { getTemplate } from "@/features/templates/registry";
import { portfolioToTemplateData } from "@/features/templates/transform";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { canUseTemplate, resolveAccessForUser } from "@/lib/entitlements";
import { PortfolioViewTracker } from "@/features/analytics/components/portfolio-view-tracker";
import { PortfolioClickTracker } from "@/features/analytics/components/portfolio-click-tracker";
import { getPortfolioPublicUrl } from "@/lib/domain";
import { portfolioSiteTrackingUrl } from "@/features/connected-portfolio/lib/primary";
import { toPublicConnectedPortfolio } from "@/features/connected-portfolio/server/service";
import { storedSiteProfile } from "@/features/connected-portfolio/server/site-details";
import { siteProfileHasDetails } from "@/features/connected-portfolio/lib/site-profile";
import { siteConfig } from "@/lib/site";
import { PaperTemplate } from "@/features/templates/paper/paper-template";
import { PortfolioSiteSection, type ConnectedPlatform } from "@/features/connected-portfolio/components/portfolio-site-section";
import { buildPrimarySiteTemplateData } from "@/features/connected-portfolio/lib/primary-template-data";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const portfolio = await prisma.portfolio.findUnique({
    where: { slug, isPublished: true },
  });

  if (!portfolio) return {};

  const title = portfolio.metaTitle || portfolio.title || "Portfolio";
  const description =
    portfolio.metaDescription ||
    portfolio.headline ||
    portfolio.summary ||
    `Professional portfolio published on ${siteConfig.name}.`;

  const canonicalUrl = getPortfolioPublicUrl(slug);

  return {
    title,
    description,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      type: "profile",
      url: canonicalUrl,
      title,
      description,
      siteName: siteConfig.name,
    },
    // Images come from opengraph-image.tsx and twitter-image.tsx in this folder.
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
    robots: { index: true, follow: true },
  };
}

export default async function PortfolioPage({ params }: Props) {
  const { slug } = await params;

  const portfolio = await prisma.portfolio.findUnique({
    where: { slug, isPublished: true },
    include: {
      user: true,
      experiences: { orderBy: { sortOrder: "asc" } },
      educations: { orderBy: { sortOrder: "asc" } },
      skills: { orderBy: { sortOrder: "asc" } },
      projects: { orderBy: { sortOrder: "asc" } },
      articles: { orderBy: { sortOrder: "asc" } },
      socialProfiles: true,
      certifications: { orderBy: { sortOrder: "asc" } },
      achievements: { orderBy: { sortOrder: "asc" } },
      customSections: { orderBy: { sortOrder: "asc" } },
      linkedinImport: true,
      connectedPortfolio: { include: { siteProfile: true } },
    },
  });

  if (!portfolio) notFound();

  const connected = portfolio.connectedPortfolio
    ? toPublicConnectedPortfolio(portfolio.connectedPortfolio)
    : null;
  const siteHref = portfolioSiteTrackingUrl(slug);
  const access = resolveAccessForUser(portfolio.user);
  const data = portfolioToTemplateData({
    ...portfolio,
    // LinkedIn showcase is Pro-only; drop it if the owner's plan lapsed.
    linkedinImport: access.canUseLinkedInImport ? portfolio.linkedinImport : null,
    livePreviewProjectIds:
      access.tier === "pro" ? portfolio.livePreviewProjectIds ?? [] : [],
  });

  if (connected?.isPrimary) {
    const siteDetails = storedSiteProfile(portfolio.connectedPortfolio?.siteProfile);
    const site = siteProfileHasDetails(siteDetails) ? siteDetails : null;
    const primaryData = buildPrimarySiteTemplateData({
      base: data,
      site,
      fallbackName: portfolio.user.name || connected.title || connected.hostname,
      // Rows that came from an integration (Medium, dev.to…), as the templates treat them.
      importedArticleIds: new Set(portfolio.articles.filter((a) => a.source).map((a) => a.id)),
    });
    const hasDetails = Boolean(
      primaryData.portfolio.summary ||
        primaryData.experiences.length ||
        primaryData.skills.length ||
        primaryData.projects.length ||
        primaryData.articles.length ||
        primaryData.linkedin,
    );
    const platforms: ConnectedPlatform[] = [
      ...data.socialProfiles,
      ...(data.linkedin ? [{ platform: "linkedin", url: data.linkedin.profileUrl, username: null }] : []),
    ].filter(
      (p, i, all) =>
        /^https?:\/\//i.test(p.url) &&
        !["website", "unknown"].includes(p.platform.toLowerCase()) &&
        all.findIndex((q) => q.platform.toLowerCase() === p.platform.toLowerCase()) === i,
    ).map((p) => ({ platform: p.platform, url: p.url, username: p.username }));
    return (
      <>
        <PortfolioViewTracker slug={slug} />
        <PortfolioClickTracker slug={slug} />
        <PaperTemplate
          plain
          data={primaryData}
          afterHeader={
            <PortfolioSiteSection
              site={connected}
              siteHref={siteHref}
              name={primaryData.portfolio.title}
              hasDetails={hasDetails}
              platforms={platforms}
            />
          }
        />
      </>
    );
  }

  const templateId = canUseTemplate(access, portfolio.templateId)
    ? portfolio.templateId
    : "minimal";
  const template = getTemplate(templateId);
  const TemplateComponent = template.component;

  return (
    <>
      <PortfolioViewTracker slug={slug} />
      <PortfolioClickTracker slug={slug} />
      <TemplateComponent data={data} />
    </>
  );
}