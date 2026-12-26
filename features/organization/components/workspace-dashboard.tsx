"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  ArrowDownRight,
  ArrowUpRight,
  Bot,
  Briefcase,
  ExternalLink,
  Minus,
  Plus,
  Settings,
  UserRound,
  Users,
} from "lucide-react";
import { BrandButton, Button } from "@/components/ui/button";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { RichText } from "@/components/rich-text";
import {
  JobStatusBadge,
  Panel,
} from "@/features/organization/components/workspace-ui";
import type { WorkspaceDashboard as WorkspaceDashboardData } from "@/features/organization/api/use-organization";
import {
  JOB_STATUS_LABELS,
  PIPELINE_STAGE_LABELS,
  PIPELINE_STAGES,
} from "@/features/jobs/constants/labels";
import {
  agentPath,
  jobPath,
  newJobPath,
  orgJobsPath,
  orgPath,
  workspaceSettingsPath,
} from "@/features/organization/lib/paths";
import { cn } from "@/lib/utils";

const trendChartConfig = {
  count: {
    label: "Applications",
    color: "var(--chart-1)",
  },
} satisfies ChartConfig;

function greetingForHour(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatDayLabel(dateKey: string): string {
  return new Date(`${dateKey}T12:00:00`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function formatRelativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const diffSec = Math.max(0, Math.round((Date.now() - then) / 1000));
  if (diffSec < 45) return "just now";
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function DeltaBadge({
  value,
  meaning = "moreIsBetter",
}: {
  value: number | null;
  /** A bigger review queue is more work, so that change stays uncolored. */
  meaning?: "moreIsBetter" | "neutral";
}) {
  if (value === null) {
    return (
      <span className="inline-flex items-center gap-0.5 text-xs text-text-muted">
        <Minus className="h-3 w-3" aria-hidden />
        vs prior week
      </span>
    );
  }

  const positive = value > 0;
  const neutral = value === 0;
  const tone =
    meaning === "neutral" || neutral
      ? "text-text-secondary"
      : positive
        ? "text-success"
        : "text-danger";

  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-medium", tone)}>
      {positive ? (
        <ArrowUpRight className="h-3 w-3" aria-hidden />
      ) : neutral ? (
        <Minus className="h-3 w-3" aria-hidden />
      ) : (
        <ArrowDownRight className="h-3 w-3" aria-hidden />
      )}
      {positive ? "+" : ""}
      {value}% vs prior week
    </span>
  );
}

function MetricTile({
  label,
  value,
  tone,
  delta,
  deltaMeaning = "moreIsBetter",
  href,
  emphasized = false,
}: {
  label: string;
  value: number;
  tone: "review" | "neutral" | "success";
  delta?: number | null;
  deltaMeaning?: "moreIsBetter" | "neutral";
  href?: string;
  emphasized?: boolean;
}) {
  const active =
    (tone === "review" || tone === "success") && value > 0;
  const inner = (
    <>
      <p className="text-sm text-text-secondary">{label}</p>
      <p
        className={cn(
          "mt-3 font-semibold tabular-nums tracking-tight",
          emphasized ? "text-5xl md:text-6xl" : "text-4xl",
          tone === "review" && active && "text-brand-secondary",
          tone === "review" && !active && "text-text-muted",
          tone === "success" && active && "text-success",
          (tone === "neutral" || (tone === "success" && !active)) &&
            "text-text-primary",
        )}
      >
        {value}
      </p>
      <div className="mt-3 min-h-4">
        {delta !== undefined ? (
          <DeltaBadge value={delta} meaning={deltaMeaning} />
        ) : null}
      </div>
    </>
  );

  const className = cn(
    "flex min-h-40 flex-col rounded-[var(--radius-lg)] border p-5",
    tone === "review" && active && "border-brand-secondary/30 bg-brand-secondary/10",
    tone === "success" && active && "border-success/30 bg-success-bg",
    !(tone === "review" && active) &&
      !(tone === "success" && active) &&
      "border-border-default bg-surface-raised",
  );

  if (href) {
    return (
      <Link
        href={href}
        className={cn(
          className,
          "transition-colors",
          tone === "review" && active
            ? "hover:bg-brand-secondary/15"
            : "hover:bg-surface-base",
        )}
      >
        {inner}
      </Link>
    );
  }

  return <div className={className}>{inner}</div>;
}

export function WorkspaceDashboardSkeleton() {
  return (
    <div
      className="mx-auto w-full max-w-[1200px] space-y-6 p-4 md:p-8"
      aria-busy="true"
      aria-label="Loading"
    >
      <div className="space-y-2">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-9 w-72 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-40 w-full rounded-[var(--radius-lg)]" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)]">
        <Skeleton className="h-72 w-full rounded-[var(--radius-lg)]" />
        <Skeleton className="h-72 w-full rounded-[var(--radius-lg)]" />
      </div>
      <Skeleton className="h-56 w-full rounded-[var(--radius-lg)]" />
    </div>
  );
}

export function WorkspaceDashboard({
  orgSlug,
  data,
}: {
  orgSlug: string;
  data: WorkspaceDashboardData;
}) {
  const hour = new Date().getHours();
  const greeting = greetingForHour(hour);
  const name = data.greetingName;
  const workspaceId = data.workspace.id;
  const jobsHref = orgJobsPath(orgSlug, workspaceId);

  const pipelineRows = useMemo(
    () =>
      PIPELINE_STAGES.filter((stage) => stage !== "rejected").map((stage) => ({
        stage,
        label: PIPELINE_STAGE_LABELS[stage],
        count: data.pipeline[stage],
      })),
    [data.pipeline],
  );

  const pipelineTotal = useMemo(
    () => pipelineRows.reduce((sum, row) => sum + row.count, 0),
    [pipelineRows],
  );

  const trendTotal = useMemo(
    () => data.trend.reduce((sum, row) => sum + row.count, 0),
    [data.trend],
  );

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-10 p-4 md:p-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="font-mono text-xs uppercase tracking-wider text-text-secondary">
            {data.workspace.name}
          </p>
          <h1 className="text-balance text-2xl font-semibold tracking-tight text-text-primary md:text-3xl">
            {greeting}
            {name ? `, ${name}` : ""}
          </h1>
          <p className="max-w-xl text-body-sm text-text-secondary">
            Review today&apos;s applicants, pipeline moves, and quiet roles.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <BrandButton asChild>
            <Link href={newJobPath(orgSlug, workspaceId)}>
              <Plus className="h-4 w-4" />
              Create job
            </Link>
          </BrandButton>
          <Button variant="ghost" className="bg-[#1e1e1e] hover:bg-brand-secondary text-white" size={"sm"} asChild>
            <Link href={agentPath(orgSlug, workspaceId)}>
              <Bot className="h-4 w-4" />
              Hiring agent
            </Link>
          </Button>
          <Button variant="outline" className="hover:text-white hover:bg-brand-secondary hover:opacity-90 text-brand-secondary" size={"sm"} asChild>
            <Link href={orgPath(orgSlug, "talent")}>
              <Users className="h-4 w-4" />
              Find talent
            </Link>
          </Button>
          <Button variant="ghost" size="icon-sm" asChild aria-label="Workspace settings">
            <Link href={workspaceSettingsPath(orgSlug, workspaceId)}>
              <Settings className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricTile
          label="Needs review"
          value={data.metrics.needsReview}
          tone="review"
          emphasized
          delta={data.metrics.needsReviewDeltaPct}
          deltaMeaning="neutral"
          href={jobsHref}
        />
        <MetricTile
          label="Total applicants"
          value={data.metrics.totalApplicants}
          tone="neutral"
          delta={data.metrics.applicantsDeltaPct}
          href={jobsHref}
        />
        <MetricTile
          label="In pipeline"
          value={data.metrics.inPipeline}
          tone="neutral"
        />
        <MetricTile
          label="Offers and hired"
          value={data.metrics.offersHired}
          tone="success"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(280px,1fr)]">
        <div className="space-y-4">
          <Panel className="p-5">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-h3 text-text-primary">Last 14 days</h2>
              <p
                className={cn(
                  "text-2xl font-semibold tabular-nums tracking-tight",
                  trendTotal > 0 ? "text-text-primary" : "text-text-muted",
                )}
              >
                {trendTotal}
                <span className="ml-2 text-sm font-normal text-text-muted">
                  submitted
                </span>
              </p>
            </div>
            {trendTotal === 0 ? (
              <div className="flex h-[220px] flex-col items-center justify-center rounded-[var(--radius-md)] bg-surface-sunken px-4 text-center">
                <p className="text-body-sm text-text-secondary">
                  No applications in the last two weeks yet.
                </p>
              </div>
            ) : (
              <ChartContainer
                config={trendChartConfig}
                className="aspect-auto h-[220px] w-full"
              >
                <AreaChart
                  data={data.trend}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="applicantsFill" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="0%"
                        stopColor="var(--color-count)"
                        stopOpacity={0.28}
                      />
                      <stop
                        offset="100%"
                        stopColor="var(--color-count)"
                        stopOpacity={0.02}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="date"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    minTickGap={28}
                    tickFormatter={formatDayLabel}
                  />
                  <YAxis
                    allowDecimals={false}
                    tickLine={false}
                    axisLine={false}
                    width={28}
                  />
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        labelFormatter={(value) =>
                          typeof value === "string" ? formatDayLabel(value) : String(value)
                        }
                      />
                    }
                  />
                  <Area
                    type="monotone"
                    dataKey="count"
                    stroke="var(--color-count)"
                    fill="url(#applicantsFill)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ChartContainer>
            )}
          </Panel>

          <Panel className="p-5">
            <div className="mb-5 flex items-baseline justify-between gap-3">
              <h2 className="text-h3 text-text-primary">Pipeline</h2>
              <p className="text-sm text-text-muted">{pipelineTotal} active</p>
            </div>
            {pipelineTotal === 0 ? (
              <p className="text-body-sm text-text-secondary">
                Pipeline fills as candidates apply to your jobs.
              </p>
            ) : (
              <ul className="space-y-3">
                {pipelineRows.map((row) => {
                  const width =
                    pipelineTotal === 0
                      ? 0
                      : Math.max(row.count > 0 ? 6 : 0, (row.count / pipelineTotal) * 100);
                  const waiting = row.stage === "new" && row.count > 0;
                  const late =
                    (row.stage === "offer" || row.stage === "hired") && row.count > 0;
                  return (
                    <li key={row.stage} className="grid grid-cols-[7.5rem_1fr_2rem] items-center gap-3">
                      <span className="text-sm text-text-secondary">{row.label}</span>
                      <span className="h-2 overflow-hidden rounded-full bg-surface-sunken">
                        <span
                          className={cn(
                            "block h-full rounded-full",
                            waiting && "bg-brand-secondary",
                            late && "bg-success",
                            !waiting && !late && "bg-brand-primary/35",
                          )}
                          style={{ width: `${width}%` }}
                        />
                      </span>
                      <span
                        className={cn(
                          "text-right text-sm font-semibold tabular-nums",
                          row.count === 0 && "text-text-muted",
                          waiting && "text-brand-secondary",
                          late && "text-success",
                          row.count > 0 && !waiting && !late && "text-text-primary",
                        )}
                      >
                        {row.count}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>

        <Panel as="section" className="flex flex-col">
          <div className="flex items-baseline justify-between gap-3 border-b border-border-default px-5 py-4">
            <h2 className="text-h3 text-text-primary">Needs attention</h2>
            <p
              className={cn(
                "text-2xl font-semibold tabular-nums tracking-tight",
                data.attention.length > 0
                  ? "text-text-primary"
                  : "text-text-muted",
              )}
            >
              {data.attention.length}
            </p>
          </div>
          {data.attention.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 px-5 py-10 text-center">
              <UserRound className="h-7 w-7 text-text-muted" aria-hidden />
              <p className="text-body-sm text-text-secondary">
                Nothing waiting. New applicants and quiet roles show up here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border-default">
              {data.attention.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    className="flex items-start justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-surface-base"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="truncate font-medium text-text-primary">
                        {item.kind === "quiet_job" ? (
                          <RichText as="span" text={item.title} />
                        ) : (
                          item.title
                        )}
                      </p>
                      <p className="truncate text-body-sm text-text-secondary">
                        {item.kind === "new_applicant" ? (
                          <>
                            New applicant ·{" "}
                            <RichText as="span" text={item.subtitle} />
                          </>
                        ) : (
                          item.subtitle
                        )}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      {item.submittedAt ? (
                        <span className="text-xs text-text-muted">
                          {formatRelativeTime(item.submittedAt)}
                        </span>
                      ) : null}
                      <ExternalLink
                        className="h-3.5 w-3.5 text-text-muted"
                        aria-hidden
                      />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-h3 text-text-primary">Active jobs</h2>
          <Button variant="ghost" size="sm" asChild>
            <Link href={jobsHref}>View all</Link>
          </Button>
        </div>

        {data.jobs.length === 0 ? (
          <div className="flex flex-col items-center rounded-[var(--radius-lg)] border border-border-default bg-surface-raised px-6 py-10 text-center">
            <Briefcase className="mx-auto h-8 w-8 text-text-muted" aria-hidden />
            <h3 className="mt-3 text-h3 text-text-primary">No jobs yet</h3>
            <p className="mt-1 max-w-sm text-body-sm text-text-secondary">
              Publish a role or run the hiring agent to start seeing applicants here.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button asChild>
                <Link href={newJobPath(orgSlug, workspaceId)}>Create a job</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href={agentPath(orgSlug, workspaceId)}>Open hiring agent</Link>
              </Button>
            </div>
          </div>
        ) : (
          <ul className="divide-y divide-border-default overflow-hidden rounded-[var(--radius-lg)] border border-border-default bg-surface-raised">
            {data.jobs.map((job) => (
              <li key={job.id}>
                <Link
                  href={jobPath(orgSlug, job.id, "applicants")}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-surface-base"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="truncate font-medium text-text-primary">
                      <RichText as="span" text={job.title} />
                    </p>
                    <p className="text-body-sm text-text-secondary">
                      {job.updatedAt
                        ? `Updated ${formatRelativeTime(job.updatedAt)}`
                        : "Not updated yet"}
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <p className="text-right">
                      <span
                        className={cn(
                          "block text-xl font-semibold tabular-nums leading-none",
                          job.applicantCount > 0
                            ? "text-text-primary"
                            : "text-text-muted",
                        )}
                      >
                        {job.applicantCount}
                      </span>
                      <span className="text-xs text-text-muted">
                        applicant{job.applicantCount === 1 ? "" : "s"}
                      </span>
                    </p>
                    <JobStatusBadge
                      status={job.status}
                      label={JOB_STATUS_LABELS[job.status] ?? job.status}
                    />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
