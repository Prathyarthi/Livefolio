"use client";

import { Building2, Eye, MousePointerClick } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { usePortfolioViewers } from "@/features/connected-portfolio/api/use-connected-portfolio";
import { pluralize, relativeDay } from "@/features/connected-portfolio/lib/format";

function Stat({ label, value, sub }: { label: string; value: number; sub: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-[var(--radius-md)] border border-border-default bg-surface-sunken p-4">
      <p className="text-label uppercase text-text-secondary">{label}</p>
      <p className="font-display text-2xl font-semibold tabular-nums text-text-primary">
        {value.toLocaleString()}
      </p>
      <p className="text-xs text-text-muted">{sub}</p>
    </div>
  );
}

export function PortfolioViewersPanel() {
  const { data, isLoading, isError } = usePortfolioViewers();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Who viewed my portfolio</CardTitle>
        <CardDescription>
          Views of your Livefolio link and visits to your site through it. Companies appear when
          someone signed in to a company on Livefolio was looking.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {isLoading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-24 w-full" />
            ))}
          </div>
        ) : isError || !data ? (
          <p className="text-body-sm text-text-muted">Viewer stats are unavailable right now.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Profile views" value={data.totalViews} sub="All time" />
              <Stat label="This week" value={data.viewsThisWeek} sub="Last 7 days" />
              <Stat label="Site visits" value={data.totalVisits} sub="All time" />
              <Stat label="Visits this week" value={data.visitsThisWeek} sub="Last 7 days" />
            </div>

            <div className="flex flex-col gap-3">
              <p className="text-label uppercase text-text-secondary">Recruiter companies</p>
              {data.companies.length === 0 ? (
                <Empty className="border border-border-default p-6 md:p-8">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Building2 aria-hidden />
                    </EmptyMedia>
                    <EmptyTitle>No companies yet</EmptyTitle>
                    <EmptyDescription>
                      When a recruiter signed in to Livefolio views your profile or opens your
                      site, their company shows up here.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <ul className="divide-y divide-border-default rounded-[var(--radius-md)] border border-border-default">
                  {data.companies.map((company) => (
                    <li
                      key={company.organizationId}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                    >
                      <span className="flex min-w-0 items-center gap-2 text-body-sm font-medium text-text-primary">
                        <Building2 className="size-4 shrink-0 text-text-muted" aria-hidden />
                        <span className="truncate">{company.name}</span>
                      </span>
                      <span className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
                        {company.views > 0 ? (
                          <Badge variant="neutral">
                            <Eye aria-hidden />
                            {pluralize(company.views, "view")}
                          </Badge>
                        ) : null}
                        {company.visits > 0 ? (
                          <Badge variant="brand">
                            <MousePointerClick aria-hidden />
                            {pluralize(company.visits, "visit")}
                          </Badge>
                        ) : null}
                        <span>{relativeDay(company.lastSeenAt)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
