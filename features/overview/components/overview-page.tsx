"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Bar, BarChart, XAxis } from "recharts";
import { toast } from "sonner";
import { BrandButton } from "@/components/ui/button";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Item } from "@/components/ui/item";
import {
  CandidateTrack,
  CandidateTrackSummary,
} from "@/features/applications/components/candidate-track";
import type { StageCounts } from "@/features/applications/lib/pipeline";
import type { JobCard, JobStage } from "@/features/jobs/api/use-job-board";
import { PersonAvatar, StageLabel } from "@/features/jobs/components/job-bits";
import { JOB_STATUS_LABELS } from "@/features/jobs/constants/labels";
import { QUIET_JOB_DAYS, jobFilterParams, type JobFilters } from "@/features/jobs/lib/job-filters";
import { formatRelativeTime } from "@/features/notifications/lib/time";
import { QueryError } from "@/features/organization/components/workspace-ui";
import { useWorkspaceParam } from "@/features/organization/components/workspace-select";
import { jobPath, newJobPath, orgJobsPath } from "@/features/organization/lib/paths";
import { useOverview, type Overview } from "@/features/overview/api/use-overview";
import { SetupChecklist } from "@/features/overview/components/setup-checklist";
import { useTasks, useUpdateTask, type Task } from "@/features/tasks/api/use-tasks";
import { dueState, localDay } from "@/features/tasks/lib/tasks";
import { useMyApprovals } from "@/features/workflows/api/use-workflows";
import { stripRichTextToPlain } from "@/lib/rich-text";
import { cn } from "@/lib/utils";

const TASKS_SHOWN = 6;

const trendConfig = {
  count: { label: "Applications", color: "var(--chart-1)" },
} satisfies ChartConfig;

function dayLabel(date: string) {
  return new Date(`${date.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function Section({
  id,
  title,
  links = [],
  children,
}: {
  id?: string;
  title: string;
  links?: Array<{ href: string; label: string; title?: string }>;
  children: ReactNode;
}) {
  return (
    <section id={id} className="min-w-0 scroll-mt-20">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border-default pb-2">
        <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
        {links.length > 0 ? (
          <p className="flex gap-4 text-[13px] text-text-secondary">
            {links.map((link) => (
              <Link
                key={link.label}
                href={link.href}
                title={link.title}
                className="underline-offset-4 hover:text-text-primary hover:underline"
              >
                {link.label}
              </Link>
            ))}
          </p>
        ) : null}
      </div>
      {children}
    </section>
  );
}

const ROW = "-mx-2 flex-nowrap gap-3 border-0 px-2 py-2.5";

function Nothing({ children }: { children: ReactNode }) {
  return <p className="py-4 text-sm text-text-secondary">{children}</p>;
}

function JobRows({
  orgSlug,
  jobs,
  stages,
  showWorkspace,
}: {
  orgSlug: string;
  jobs: JobCard[];
  /** Left out where every row is in the same stage. */
  stages?: JobStage[];
  showWorkspace: boolean;
}) {
  const stageNames = new Map(stages?.map((stage) => [stage.id, stage.name]));
  return (
    <ul className="divide-y divide-border-default">
      {jobs.map((job) => {
        const candidates = job._count.applications;
        return (
          <li key={job.id}>
            <Item asChild className={ROW}>
              <Link href={jobPath(orgSlug, job.id)}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-text-primary">
                    {stripRichTextToPlain(job.title)}
                  </span>
                  {showWorkspace ? (
                    <span className="block truncate text-[13px] text-text-secondary">
                      {job.workspace.name}
                    </span>
                  ) : null}
                </span>
                {stages && candidates > 0 ? (
                  <span className="hidden w-36 shrink-0 items-center gap-2.5 sm:flex">
                    <CandidateTrack counts={job.pipeline ?? {}} />
                    <span className="w-6 text-right text-[13px] tabular-nums text-text-secondary">
                      {candidates}
                    </span>
                  </span>
                ) : null}
                {stages ? (
                  <span className="w-32 shrink-0">
                    <StageLabel
                      name={
                        (job.stageId && stageNames.get(job.stageId)) ||
                        JOB_STATUS_LABELS[job.status]
                      }
                      status={job.status}
                      className="max-w-full"
                    />
                  </span>
                ) : null}
                <span className="hidden w-14 shrink-0 text-right text-[13px] text-text-muted sm:block">
                  {formatRelativeTime(job.lastActivityAt)}
                </span>
              </Link>
            </Item>
          </li>
        );
      })}
    </ul>
  );
}

/** Jobs this person has to approve. Hidden when there are none. */
function MyApprovals({ orgSlug }: { orgSlug: string }) {
  const { data } = useMyApprovals(orgSlug);
  if (!data || data.approvals.length === 0) return null;
  return (
    <Section title="Waiting for your approval">
      <ul className="divide-y divide-border-default">
        {data.approvals.map(({ id, job, run, createdAt }) => (
          <li key={id}>
            <Item asChild className={ROW}>
              <Link href={jobPath(orgSlug, job.id)}>
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-text-primary">
                  {stripRichTextToPlain(job.title)}
                </span>
                <span className="shrink-0 text-[13px] text-text-secondary">
                  {run.workflow.name}, asked {formatRelativeTime(createdAt)}
                </span>
              </Link>
            </Item>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function OpenTasks({
  orgSlug,
  workspaceId,
}: {
  orgSlug: string;
  workspaceId: string | null;
}) {
  const { data: tasks, isLoading, error, refetch } = useTasks(orgSlug, {
    workspaceId,
    open: true,
  });
  const updateTask = useUpdateTask(orgSlug);
  const today = localDay();

  if (isLoading) return <RowsSkeleton rows={3} />;
  if (error || !tasks) {
    return <QueryError error={error} onRetry={() => void refetch()} className="mt-3" />;
  }
  if (tasks.length === 0) {
    return <Nothing>No open tasks. Add them from a job&apos;s Tasks tab.</Nothing>;
  }

  function complete(task: Task) {
    updateTask.mutate(
      { id: task.id, changes: { status: "done" } },
      {
        onSuccess: () =>
          toast.success("Task done", {
            action: {
              label: "Undo",
              onClick: () =>
                updateTask.mutate({ id: task.id, changes: { status: task.status } }),
            },
          }),
        onError: (failure) => toast.error(failure.message),
      },
    );
  }

  return (
    <ul className="divide-y divide-border-default">
      {tasks.slice(0, TASKS_SHOWN).map((task) => {
        const due = dueState(task, today);
        return (
          <li key={task.id} className="flex items-center gap-3 py-2.5">
            <Checkbox
              checked={updateTask.isPending && updateTask.variables?.id === task.id}
              disabled={!task.canEdit || updateTask.isPending}
              onCheckedChange={() => complete(task)}
              aria-label={`Mark “${task.title}” done`}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-text-primary">{task.title}</p>
              {task.job ? (
                <Link
                  href={jobPath(orgSlug, task.job.id)}
                  className="block truncate text-[13px] text-text-secondary underline-offset-4 hover:underline"
                >
                  {stripRichTextToPlain(task.job.title)}
                </Link>
              ) : null}
            </div>
            {task.dueDate ? (
              <span
                className={cn(
                  "shrink-0 text-[13px]",
                  due === "overdue" ? "text-danger" : "text-text-muted",
                )}
              >
                {due === "today" ? "Today" : dayLabel(task.dueDate)}
              </span>
            ) : null}
            {task.assignee ? (
              <span title={task.assignee.name}>
                <PersonAvatar person={task.assignee} />
              </span>
            ) : null}
          </li>
        );
      })}
      {tasks.length > TASKS_SHOWN ? (
        <li className="py-2 text-[13px] text-text-secondary">
          {tasks.length - TASKS_SHOWN} more, sorted by due date
        </li>
      ) : null}
    </ul>
  );
}

function NewApplicants({ orgSlug, data }: { orgSlug: string; data: Overview }) {
  if (data.newApplicants.length === 0) {
    return <Nothing>Nobody is waiting for a first review.</Nothing>;
  }
  return (
    <ul className="divide-y divide-border-default">
      {data.newApplicants.map((applicant) => (
        <li key={applicant.id}>
          <Item asChild className={ROW}>
            <Link href={jobPath(orgSlug, applicant.job.id, "applicants", applicant.id)}>
              <PersonAvatar person={applicant.user} className="size-7" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-text-primary">
                  {applicant.user.name}
                </span>
                <span className="block truncate text-[13px] text-text-secondary">
                  {stripRichTextToPlain(applicant.job.title)}
                </span>
              </span>
              <span className="shrink-0 text-[13px] text-text-muted">
                {formatRelativeTime(applicant.submittedAt)}
              </span>
            </Link>
          </Item>
        </li>
      ))}
    </ul>
  );
}

function Figures({
  data,
  jobsHref,
}: {
  data: Overview;
  jobsHref: (filters: Partial<JobFilters>) => string;
}) {
  const { counts } = data;
  const figures = [
    { label: "Active jobs", value: counts.active, href: jobsHref({ statuses: ["published"] }) },
    ...(data.awaitingStageIds.length
      ? [
          {
            label: "Awaiting approval",
            value: counts.awaitingApproval,
            href: jobsHref({ stages: data.awaitingStageIds }),
          },
        ]
      : []),
    { label: "New candidates", value: counts.newApplicants, href: "#applicants" },
    {
      label: "Open tasks",
      value: counts.openTasks,
      note: counts.overdueTasks ? `${counts.overdueTasks} overdue` : null,
      href: "#tasks",
    },
    {
      label: "Quiet jobs",
      value: counts.quiet,
      href: jobsHref({ quiet: true }),
      title: `Open jobs nobody has touched in ${QUIET_JOB_DAYS} days`,
    },
  ];
  return (
    <ul
      aria-label="At a glance"
      className="grid grid-cols-2 gap-x-6 gap-y-4 border-y border-border-default py-4 sm:grid-cols-3 lg:flex lg:gap-x-0 lg:divide-x lg:divide-border-default"
    >
      {figures.map((figure) => (
        <li key={figure.label} className="lg:flex-1 lg:px-6 lg:first:pl-0 lg:last:pr-0">
          <Link href={figure.href} title={figure.title} className="group flex flex-col gap-0.5">
            <span className="text-[13px] text-text-secondary underline-offset-4 group-hover:text-text-primary group-hover:underline">
              {figure.label}
            </span>
            <span className="flex items-baseline gap-2">
              <span
                className={cn(
                  "text-2xl font-semibold tracking-tight tabular-nums",
                  figure.value ? "text-text-primary" : "text-text-muted",
                )}
              >
                {figure.value.toLocaleString()}
              </span>
              {figure.note ? <span className="text-[13px] text-danger">{figure.note}</span> : null}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Candidates({ data }: { data: Overview }) {
  const counts: StageCounts = Object.fromEntries(
    data.pipeline.map((row) => [row.stage, row.count]),
  );
  const recent = data.trend.reduce((sum, row) => sum + row.count, 0);
  const total = data.pipeline.reduce((sum, row) => sum + row.count, 0);
  const days = data.trend.length;
  if (total === 0) {
    return (
      <Section title="Candidates">
        <Nothing>Nobody has applied yet. Candidates show up here once a job is published.</Nothing>
      </Section>
    );
  }
  return (
    <div className="grid items-start gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <Section title="Candidates by stage">
        <CandidateTrackSummary counts={counts} className="pt-4" />
      </Section>
      <Section title={`Applications, last ${days} days`}>
        {recent === 0 ? (
          <Nothing>Nobody applied in the last {days} days.</Nothing>
        ) : (
          <div className="flex items-end gap-5 pt-4">
            <p className="text-2xl font-semibold tracking-tight text-text-primary tabular-nums">
              {recent.toLocaleString()}
            </p>
            <ChartContainer
              config={trendConfig}
              className="aspect-auto h-16 min-w-0 flex-1"
              role="img"
              aria-label={`${recent} applications in the last ${days} days, by day`}
            >
              <BarChart data={data.trend} margin={{ left: 0, right: 0, top: 0, bottom: 0 }}>
                <XAxis
                  dataKey="date"
                  tickLine={false}
                  tickFormatter={dayLabel}
                  ticks={[data.trend[0].date, data.trend[days - 1].date]}
                  interval="preserveStartEnd"
                  height={18}
                />
                <ChartTooltip
                  content={
                    <ChartTooltipContent labelFormatter={(value) => dayLabel(String(value))} />
                  }
                />
                <Bar dataKey="count" fill="var(--color-count)" radius={2} isAnimationActive={false} />
              </BarChart>
            </ChartContainer>
          </div>
        )}
      </Section>
    </div>
  );
}

function RowsSkeleton({ rows }: { rows: number }) {
  return (
    <div className="flex flex-col gap-3 py-4" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-5 w-full" />
      ))}
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-16 w-full" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Skeleton className="h-80 w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    </div>
  );
}

export function OverviewPage({ orgSlug }: { orgSlug: string }) {
  const { workspaces, workspace, isLoading: orgLoading } = useWorkspaceParam(orgSlug);
  const workspaceId = workspace?.id ?? null;
  const { data, isLoading, error, refetch } = useOverview(orgSlug, workspaceId);

  function jobsHref(filters: Partial<JobFilters>) {
    const query = jobFilterParams({ ...filters, workspace: workspaceId }).toString();
    return query ? `${orgJobsPath(orgSlug)}?${query}` : orgJobsPath(orgSlug);
  }

  const showWorkspace = !workspace && workspaces.length > 1;

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-8 p-4 pb-12 md:p-8">
      <header className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-text-primary">
            Overview
          </h1>
          <p className="truncate text-sm text-text-secondary">
            {workspace?.name ?? "All workspaces"}
          </p>
        </div>
        {workspaces.length > 0 && data?.permissions.manageJobs ? (
          <BrandButton asChild>
            <Link href={newJobPath(orgSlug, workspaceId)}>
              <Plus aria-hidden />
              New job
            </Link>
          </BrandButton>
        ) : null}
      </header>

      {isLoading || orgLoading ? (
        <OverviewSkeleton />
      ) : error || !data ? (
        <QueryError
          error={error}
          fallback="Couldn't load the overview."
          onRetry={() => void refetch()}
        />
      ) : (
        <>
          {data.setup ? <SetupChecklist orgSlug={orgSlug} setup={data.setup} /> : null}
          {workspaces.length === 0 ? (
            data.setup ? null : (
              <p className="text-sm text-text-secondary">
                You haven&apos;t been added to a workspace yet. Ask an owner or admin
                of this company to add you.
              </p>
            )
          ) : (
            <>
              <Figures data={data} jobsHref={jobsHref} />
              <Candidates data={data} />
              <div className="grid items-start gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
                <div className="flex min-w-0 flex-col gap-8">
                  <MyApprovals orgSlug={orgSlug} />
                  {data.awaitingJobs.length > 0 ? (
                    <Section
                      title="Awaiting approval"
                      links={
                        data.counts.awaitingApproval > data.awaitingJobs.length
                          ? [
                              {
                                href: jobsHref({ stages: data.awaitingStageIds }),
                                label: `See all ${data.counts.awaitingApproval}`,
                              },
                            ]
                          : []
                      }
                    >
                      <JobRows
                        orgSlug={orgSlug}
                        jobs={data.awaitingJobs}
                        showWorkspace={showWorkspace}
                      />
                    </Section>
                  ) : null}
                  <Section title="Recent jobs" links={[{ href: jobsHref({}), label: "All jobs" }]}>
                    {data.recentJobs.length === 0 ? (
                      <Nothing>
                        No jobs yet.{" "}
                        {data.permissions.manageJobs ? (
                          <Link
                            href={newJobPath(orgSlug, workspaceId)}
                            className="text-text-primary underline underline-offset-4"
                          >
                            Create the first one
                          </Link>
                        ) : null}
                      </Nothing>
                    ) : (
                      <JobRows
                        orgSlug={orgSlug}
                        jobs={data.recentJobs}
                        stages={data.stages}
                        showWorkspace={showWorkspace}
                      />
                    )}
                  </Section>
                </div>
                <div className="flex min-w-0 flex-col gap-8">
                  <Section id="applicants" title="Waiting for a first review">
                    <NewApplicants orgSlug={orgSlug} data={data} />
                  </Section>
                  <Section id="tasks" title="Open tasks">
                    <OpenTasks orgSlug={orgSlug} workspaceId={workspaceId} />
                  </Section>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
