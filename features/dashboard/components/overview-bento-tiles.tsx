"use client";

import Link from "next/link";
import { ArrowRight, BadgeCheck, Globe, SquareArrowOutUpRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { RemoteImage } from "@/features/connected-portfolio/components/remote-image";
import { pluralize } from "@/features/connected-portfolio/lib/format";
import type {
  OwnerConnectedPortfolio,
  PortfolioViewersSummary,
} from "@/features/connected-portfolio/lib/types";
import { cn } from "@/lib/utils";

const PORTFOLIO_SITE_HREF = "/dashboard/portfolio-site";
const PLATFORMS = ["Framer", "Webflow", "Notion", "Custom domain"] as const;

/**
 * Stat bento tile on Overview: one display-scale weekly view count paired with
 * secondary visit/company metrics so the hero doesn't need to carry numbers.
 */
export function OverviewReachTile({
  stats,
  isLoading,
  hasSite,
  isPublished,
  className,
}: {
  stats: PortfolioViewersSummary | undefined;
  isLoading: boolean;
  hasSite: boolean;
  isPublished: boolean;
  className?: string;
}) {
  const viewsThisWeek = stats?.viewsThisWeek ?? 0;
  const totalViews = stats?.totalViews ?? 0;
  const visitsThisWeek = stats?.visitsThisWeek ?? 0;
  const companies = stats?.companies ?? [];

  return (
    <section
      aria-labelledby="overview-reach-title"
      className={cn(
        "flex flex-col justify-between gap-5 rounded-[var(--radius-xl)] border border-border-default bg-surface-raised p-6 shadow-[var(--shadow-card)]",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="overview-reach-title" className="text-h3 text-text-primary">
          Reach
        </h2>
        <Button size="sm" variant="outline" asChild>
          <Link href="/dashboard/analytics">
            Analytics
            <ArrowRight aria-hidden />
          </Link>
        </Button>
      </div>

      <div>
        <p className="text-xs text-text-muted">Profile views this week</p>
        {isLoading ? (
          <Skeleton className="mt-2 h-12 w-24 rounded-[var(--radius-md)]" />
        ) : (
          <p className="mt-1 whitespace-nowrap font-display text-5xl font-semibold leading-none tracking-tight tabular-nums text-text-primary">
            {viewsThisWeek.toLocaleString()}
          </p>
        )}
      </div>

      <div className="space-y-2.5 border-t border-border-default pt-4">
        <dl className="grid grid-cols-2 gap-4">
          <div>
            <dt className="text-xs text-text-muted">
              {hasSite ? "Site visits (7d)" : "All-time views"}
            </dt>
            <dd className="mt-0.5 font-display text-xl font-semibold tabular-nums text-text-primary">
              {isLoading ? (
                <Skeleton className="mt-1 h-6 w-12 rounded-[var(--radius-sm)]" />
              ) : (
                (hasSite ? visitsThisWeek : totalViews).toLocaleString()
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-text-muted">Companies</dt>
            <dd className="mt-0.5 font-display text-xl font-semibold tabular-nums text-text-primary">
              {isLoading ? (
                <Skeleton className="mt-1 h-6 w-10 rounded-[var(--radius-sm)]" />
              ) : (
                companies.length.toLocaleString()
              )}
            </dd>
          </div>
        </dl>

        {!isLoading && companies.length > 0 ? (
          <p className="truncate text-xs text-text-muted">
            Latest: {companies.slice(0, 2).map((c) => c.name).join(", ")}
            {companies.length > 2 ? ` +${pluralize(companies.length - 2, "more", "more")}` : ""}
          </p>
        ) : !isPublished ? (
          <p className="text-xs text-text-muted">
            Publish your portfolio to start counting views.
          </p>
        ) : null}
      </div>
    </section>
  );
}

/**
 * Portfolio site bento tile on Overview: compact site identity + verification status,
 * or a balanced connect prompt when no external site is linked yet.
 */
export function OverviewSiteTile({
  site,
  isLoading,
  className,
}: {
  site: OwnerConnectedPortfolio | null | undefined;
  isLoading: boolean;
  className?: string;
}) {
  if (isLoading) {
    return <Skeleton className={cn("min-h-44 w-full rounded-[var(--radius-xl)]", className)} />;
  }

  if (!site) {
    return (
      <section
        aria-labelledby="overview-site-title"
        className={cn(
          "flex flex-col justify-between gap-4 rounded-[var(--radius-xl)] border border-border-default bg-surface-raised p-6 shadow-[var(--shadow-card)]",
          className,
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 id="overview-site-title" className="text-h3 text-text-primary">
              Portfolio site
            </h2>
            <p className="text-body-sm text-text-secondary">
              Built a site elsewhere? Link it or make it your primary portfolio.
            </p>
          </div>
          <Button size="sm" variant="outline" className="shrink-0" asChild>
            <Link href={PORTFOLIO_SITE_HREF}>
              <Globe aria-hidden />
              Connect
            </Link>
          </Button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PLATFORMS.map((label) => (
            <span
              key={label}
              className="rounded-full border border-border-default bg-surface-sunken/70 px-2.5 py-1 text-xs text-text-secondary"
            >
              {label}
            </span>
          ))}
        </div>
      </section>
    );
  }

  const title = site.title?.trim() || site.hostname;

  return (
    <section
      aria-labelledby="overview-site-title"
      className={cn(
        "flex flex-col justify-between gap-4 rounded-[var(--radius-xl)] border border-border-default bg-surface-raised p-6 shadow-[var(--shadow-card)]",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="overview-site-title" className="text-h3 text-text-primary">
              Portfolio site
            </h2>
            {site.verified ? (
              <Badge variant="success">
                <BadgeCheck aria-hidden />
                Verified
              </Badge>
            ) : (
              <Link
                href={`${PORTFOLIO_SITE_HREF}?tab=verification`}
                className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
              >
                <Badge variant="warning" className="transition-opacity hover:opacity-85">
                  Not verified
                </Badge>
              </Link>
            )}
          </div>
          <p className="text-body-sm text-text-secondary">
            {site.isPrimary
              ? "Your primary portfolio for your link and recruiters."
              : "Linked at the top of your Livefolio."}
          </p>
        </div>
        <Button size="sm" variant="outline" className="shrink-0" asChild>
          <Link href={PORTFOLIO_SITE_HREF}>
            Manage
            <ArrowRight aria-hidden />
          </Link>
        </Button>
      </div>

      <a
        href={site.url}
        target="_blank"
        rel="noopener noreferrer"
        className="group flex min-w-0 items-center gap-3 rounded-[var(--radius-lg)] border border-border-default bg-surface-sunken/60 p-3 transition-colors hover:border-border-strong"
      >
        <RemoteImage
          src={site.faviconUrl}
          width={36}
          height={36}
          className="size-9 shrink-0 rounded-[var(--radius-md)] border border-border-default bg-surface-raised"
          fallback={
            <span className="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-border-default bg-surface-raised">
              <Globe className="size-4 text-text-muted" aria-hidden />
            </span>
          }
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-body-sm font-medium text-text-primary group-hover:underline">
            {title}
          </p>
          <p className="truncate text-xs text-text-muted">{site.hostname}</p>
        </div>
        <SquareArrowOutUpRight
          className="size-4 shrink-0 text-text-muted transition-colors group-hover:text-text-primary"
          aria-hidden
        />
      </a>
    </section>
  );
}
