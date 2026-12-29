"use client";

import { useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { FileText } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { usePortfolio, useUpdateSlug } from "@/features/portfolio/api/use-portfolio";
import { CreatePortfolioPrompt } from "@/features/portfolio/components/create-portfolio-prompt";
import { useBadges } from "@/features/badges/api/use-badges";
import { BadgeShelf } from "@/features/badges/components/badge-shelf";
import {
  useConnectedPortfolio,
  usePortfolioViewers,
} from "@/features/connected-portfolio/api/use-connected-portfolio";
import {
  OverviewReachTile,
  OverviewSiteTile,
} from "@/features/dashboard/components/overview-bento-tiles";
import { OverviewHero } from "@/features/dashboard/components/overview-hero";
import { clearClaimedSlug, readClaimedSlug } from "@/lib/claim-slug";

function ClaimedSlugApplier({ slug }: { slug: string | null | undefined }) {
  const applied = useRef(false);
  const updateSlug = useUpdateSlug();

  useEffect(() => {
    if (slug) {
      clearClaimedSlug();
      return;
    }
    const claimed = readClaimedSlug();
    if (applied.current || !claimed) return;
    applied.current = true;
    updateSlug.mutate(claimed, {
      onSuccess: () => clearClaimedSlug(),
      onError: () => clearClaimedSlug(),
    });
  }, [slug, updateSlug]);

  return null;
}

export default function DashboardPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const { data: portfolio, isLoading } = usePortfolio();
  const { data: site, isLoading: siteLoading } = useConnectedPortfolio(Boolean(portfolio));
  const viewers = usePortfolioViewers(Boolean(portfolio));
  const badgesQuery = useBadges();

  const fullName = session?.user?.name?.trim() || "";
  const firstName = fullName.split(" ")[0] || "there";
  const profileEmpty = portfolio
    ? !portfolio.skills?.length && !portfolio.experiences?.length
    : false;
  const badgesCount = badgesQuery.data?.badges.length ?? 0;
  const hasBadgesSlot = badgesQuery.isLoading || badgesCount > 0;
  const wideBadges = badgesQuery.isLoading || badgesCount >= 4;

  return (
    <>
      {portfolio ? <ClaimedSlugApplier slug={portfolio.slug} /> : null}
      <div className="@container mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 py-2 md:py-4">
        <header className="space-y-1">
          <p className="eyebrow uppercase">Overview</p>
          <h1 className="text-h2 text-text-primary">Hi, {firstName}</h1>
          <p className="text-body-sm text-text-secondary">
            {!portfolio && !isLoading
              ? "Create a portfolio to unlock the editor and preview."
              : profileEmpty
                ? "Import a resume to fill most sections, then tweak anything by hand."
                : "Here is what people see at your link right now."}
          </p>
        </header>

        {isLoading ? (
          <div className="grid grid-cols-1 gap-4 @xl:grid-cols-2 @4xl:grid-cols-12">
            <Skeleton className="h-72 w-full rounded-[var(--radius-xl)] @xl:col-span-2 @4xl:col-span-8" />
            <Skeleton className="h-72 w-full rounded-[var(--radius-xl)] @xl:col-span-1 @4xl:col-span-4" />
            <Skeleton className="h-44 w-full rounded-[var(--radius-xl)] @xl:col-span-1 @4xl:col-span-5" />
            <Skeleton className="h-44 w-full rounded-[var(--radius-xl)] @xl:col-span-2 @4xl:col-span-7" />
          </div>
        ) : portfolio ? (
          <div className="grid grid-cols-1 gap-4 @xl:grid-cols-2 @4xl:grid-cols-12">
            <OverviewHero
              portfolio={portfolio}
              name={portfolio.title?.trim() || fullName || "Your name"}
              site={site}
              className="@xl:col-span-2 @4xl:col-span-8"
            />
            <OverviewReachTile
              stats={viewers.data}
              isLoading={viewers.isLoading}
              hasSite={Boolean(site)}
              isPublished={Boolean(portfolio.isPublished)}
              className="@xl:col-span-1 @4xl:col-span-4"
            />
            <OverviewSiteTile
              site={site}
              isLoading={siteLoading}
              className={
                !hasBadgesSlot
                  ? "@xl:col-span-2 @4xl:col-span-12"
                  : wideBadges
                    ? "@xl:col-span-1 @4xl:col-span-5"
                    : "@xl:col-span-1 @4xl:col-span-7"
              }
            />
            <BadgeShelf
              showSkeleton
              className={
                wideBadges
                  ? "@xl:col-span-2 @4xl:col-span-7"
                  : "@xl:col-span-2 @4xl:col-span-5"
              }
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-12">
            <div
              className={
                hasBadgesSlot
                  ? "flex flex-col items-center justify-center gap-4 rounded-[var(--radius-xl)] border border-border-default bg-surface-raised px-6 py-12 text-center shadow-[var(--shadow-card)] @4xl:col-span-8"
                  : "flex flex-col items-center justify-center gap-4 rounded-[var(--radius-xl)] border border-border-default bg-surface-raised px-6 py-12 text-center shadow-[var(--shadow-card)] @4xl:col-span-12"
              }
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] bg-brand-light">
                <FileText className="h-6 w-6 text-brand-primary" aria-hidden />
              </span>
              <div className="space-y-1">
                <h2 className="text-h3 text-text-primary">No portfolio yet</h2>
                <p className="prose-measure mx-auto text-body-sm text-text-secondary">
                  Create your portfolio to unlock the editor, imports, and preview.
                </p>
              </div>
              <CreatePortfolioPrompt
                className="mx-auto w-full max-w-xs items-center"
                buttonClassName="sm:min-w-[13rem] sm:w-auto"
                onCreated={() => router.push("/dashboard/import")}
              />
            </div>
            <BadgeShelf showSkeleton className="@4xl:col-span-4" />
          </div>
        )}
      </div>
    </>
  );
}