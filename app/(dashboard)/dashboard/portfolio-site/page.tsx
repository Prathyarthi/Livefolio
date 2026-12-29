import { PortfolioSitePage } from "@/features/connected-portfolio/components/portfolio-site-page";
import { parsePortfolioSiteTab } from "@/features/connected-portfolio/lib/types";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { tab } = await searchParams;
  return <PortfolioSitePage initialTab={parsePortfolioSiteTab(tab)} />;
}