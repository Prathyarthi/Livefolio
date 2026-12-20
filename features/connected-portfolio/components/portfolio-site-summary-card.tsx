"use client";

import Link from "next/link";
import { ArrowRight, BadgeCheck, Globe } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useConnectedPortfolio,
  usePortfolioViewers,
} from "@/features/connected-portfolio/api/use-connected-portfolio";
import { pluralize } from "@/features/connected-portfolio/lib/format";
import { RemoteImage } from "./remote-image";

const PAGE_HREF = "/dashboard/portfolio-site";

/** Compact status for Overview and Settings; the full experience lives on the Portfolio site page. */
export function PortfolioSiteSummaryCard({ showViewers = true }: { showViewers?: boolean }) {
  const { data: site, isLoading } = useConnectedPortfolio();
  const viewers = usePortfolioViewers(showViewers);

  if (isLoading) {
    return <Skeleton className="h-32 w-full rounded-[var(--radius-lg)]" />;
  }

  if (!site) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Portfolio site</CardTitle>
          <CardDescription>
            Already have a portfolio built elsewhere? Connect it, verify it is yours, and see which
            companies visit.
          </CardDescription>
          <CardAction>
            <Button size="sm" variant="outline" asChild>
              <Link href={PAGE_HREF}>
                <Globe aria-hidden />
                Connect site
              </Link>
            </Button>
          </CardAction>
        </CardHeader>
      </Card>
    );
  }

  const title = site.title?.trim() || site.hostname;
  const stats = viewers.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Portfolio site</CardTitle>
        <CardDescription>
          {site.isPrimary
            ? "Your site is your primary portfolio."
            : "Your Livefolio is your primary portfolio, with your site linked."}
        </CardDescription>
        <CardAction>
          <Button size="sm" variant="outline" asChild>
            <Link href={PAGE_HREF}>
              Manage
              <ArrowRight aria-hidden />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <RemoteImage
            src={site.faviconUrl}
            width={32}
            height={32}
            className="size-8 shrink-0 rounded-[var(--radius-sm)] border border-border-default"
            fallback={
              <span className="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-surface-sunken">
                <Globe className="size-4 text-text-muted" aria-hidden />
              </span>
            }
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-body-sm font-medium text-text-primary">{title}</p>
            <p className="truncate text-xs text-text-muted">{site.hostname}</p>
          </div>
          <div className="hidden shrink-0 flex-wrap justify-end gap-1.5 sm:flex">
            {site.verified ? (
              <Badge variant="success">
                <BadgeCheck aria-hidden />
                Verified
              </Badge>
            ) : (
              <Badge variant="warning">Not verified</Badge>
            )}
          </div>
        </div>
        {showViewers && stats ? (
          <dl className="grid grid-cols-2 gap-2 border-t border-border-default pt-4">
            <div>
              <dt className="text-xs text-text-muted">Site visits this week</dt>
              <dd className="font-display text-xl font-semibold tabular-nums text-text-primary">
                {stats.visitsThisWeek.toLocaleString()}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-text-muted">Companies</dt>
              <dd className="font-display text-xl font-semibold tabular-nums text-text-primary">
                {stats.companies.length.toLocaleString()}
              </dd>
            </div>
          </dl>
        ) : null}
        {showViewers && stats && stats.companies.length > 0 ? (
          <p className="text-xs text-text-muted">
            Latest: {stats.companies.slice(0, 3).map((c) => c.name).join(", ")}
            {stats.companies.length > 3 ? ` and ${pluralize(stats.companies.length - 3, "more", "more")}` : ""}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
