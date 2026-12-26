"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Bar, BarChart, XAxis } from "recharts";
import { Plus } from "lucide-react";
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
import type { JobCard, JobStage } from "@/features/jobs/api/use-job-board";
import { PersonAvatar, StageLabel } from "@/features/jobs/components/job-bits";
import { JOB_STATUS_LABELS, PIPELINE_STAGE_LABELS } from "@/features/jobs/constants/labels";
import { QUIET_JOB_DAYS, jobFilterParams, type JobFilters } from "@/features/jobs/lib/job-filters";
import { formatRelativeTime } from "@/features/notifications/lib/time";
import { QueryError } from "@/features/organization/components/workspace-ui";
import { useWorkspaceParam } from "@/features/organization/components/workspace-select";
import { jobPath, newJobPath, orgJobsPath } from "@/features/organization/lib/paths";
import { useOverview, type Overview } from "@/features/overview/api/use-overview";
import { SetupChecklist } from "@/features/overview/components/setup-checklist";
import { useTasks, useUpdateTask, type Task } from "@/features/tasks/api/use-tasks";
import { dueState, localDay } from "@/features/tasks/lib/tasks";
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
  link,
  children,
}: {
  id?: string;
  title: string;
  link?: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <section id={id} className="flex min-w-0 scroll-mt-20 flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
        {link ? (
          <Link
            href={link.href}
            className="text-xs text-text-secondary underline-offset-4 hover:text-text-primary hover:underline"
          >
            {link.label}
          </Link>
        ) : null}
      </div>
      <div className="overflow-hidden rounded-[var(--radius-lg)] border border-border-default bg-surface-raised">
        {children}
      </div>
    </section>
  );
}

function Nothing({ children }: { children: ReactNode }) {
  return <p className="px-4 py-5 text-sm text-text-secondary">{children}</p>;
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
    { label: "New applicants", value: counts.newApplicants, href: "#applicants" },
    {
      label: "Open tasks",
      value: counts.openTasks,
      note: counts.overdueTasks ? `${counts.overdueTasks} overdue` : null,
      href: "#tasks",
    },
    {
      label: "No recent activity",
      value: counts.quiet,
      href: jobsHref({ quiet: true }),
      title: `Open jobs nobody has touched in ${QUIET_JOB_DAYS} days`,
    },
  ];
  return (
    <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-lg)] border border-border-default bg-border-default sm:flex">
      {figures.map((figure) => (
        <li key={figure.label} className="flex-1 bg-surface-raised last:odd:col-span-2">
          <Link
            href={figure.href}
            title={figure.title}
            className="flex h-full flex-col gap-0.5 px-4 py-3 transition-colors hover:bg-surface-sunken"
          >
            <span className="text-xs text-text-secondary">{figure.label}</span>
            <span className="flex items-baseline gap-2">
              <span
                className={cn(
                  "text-lg font-semibold tabular-nums",
                  figure.value ? "text-text-primary" : "text-text-muted",
                )}
              >
                {figure.value.toLocaleString()}
              </span>
              {figure.note ? (
                <span className="text-xs text-danger">{figure.note}</span>
              ) : null}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function JobRows({
  orgSlug,
  jobs,
  stages,
  showWorkspace,
}: {
  orgSlug: string;
  jobs: JobCard[];
  stages: JobStage[];
  showWorkspace: boolean;
}) {
  const stageNames = new Map(stages.map((stage) => [stage.id, stage.name]));
  return (
    <ul className="divide-y divide-border-default">
      {jobs.map((job) => (
        <li key={job.id}>
          <Link
            href={jobPath(orgSlug, job.id)}
            className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface-sunken"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-text-primary">
                {stripRichTextToPlain(job.title)}
              </span>
              <span className="block truncate text-xs text-text-muted">
                {showWorkspace ? `${job.workspace.name}, ` : ""}
                {job._count.applications}{" "}
                {job._count.applications === 1 ? "applicant" : "applicants"}
              </span>
            </span>
            <StageLabel
              name={
                (job.stageId && stageNames.get(job.stageId)) ||
                JOB_STATUS_LABELS[job.status]
              }
              status={job.status}
              className="max-w-32"
            />
            <span
              title={job.recruiter ? `Recruiter: ${job.recruiter.name}` : undefined}
              className="hidden w-5 shrink-0 sm:block"
            >
              {job.recruiter ? <PersonAvatar person={job.recruiter} /> : null}
            </span>
            <span className="hidden w-16 shrink-0 text-right text-xs text-text-muted sm:block">
              {formatRelativeTime(job.lastActivityAt)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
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
    return <QueryError error={error} onRetry={() => void refetch()} className="border-0" />;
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
          <li key={task.id} className="flex items-center gap-3 px-4 py-2.5">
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
                  className="block truncate text-xs text-text-muted underline-offset-4 hover:underline"
                >
                  {stripRichTextToPlain(task.job.title)}
                </Link>
              ) : null}
            </div>
            {task.dueDate ? (
              <span
                className={cn(
                  "shrink-0 text-xs",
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
        <li className="px-4 py-2 text-xs text-text-muted">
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
          <Link
            href={jobPath(orgSlug, applicant.job.id, "applicants", applicant.id)}
            className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface-sunken"
          >
            <PersonAvatar person={applicant.user} className="size-7" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-text-primary">
                {applicant.user.name}
              </span>
              <span className="block truncate text-xs text-text-muted">
                {stripRichTextToPlain(applicant.job.title)}
              </span>
            </span>
            <span className="shrink-0 text-xs text-text-muted">
              {formatRelativeTime(applicant.submittedAt)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Candidates({ data }: { data: Overview }) {
  const rows = data.pipeline.filter((row) => row.stage !== "rejected");
  const most = Math.max(1, ...rows.map((row) => row.count));
  const recent = data.trend.reduce((sum, row) => sum + row.count, 0);
  return (
    <div className="flex flex-col divide-y divide-border-default">
      <dl className="flex flex-col gap-1.5 px-4 py-3">
        {rows.map((row) => (
          <div
            key={row.stage}
            className="grid grid-cols-[6.5rem_minmax(0,1fr)_2.5rem] items-center gap-2 text-xs"
          >
            <dt className="truncate text-text-secondary">
              {PIPELINE_STAGE_LABELS[row.stage]}
            </dt>
            <dd className="contents">
              <span className="h-1.5 rounded-full bg-surface-sunken" aria-hidden>
                <span
                  className="block h-full rounded-full bg-text-muted"
                  style={{ width: `${(row.count / most) * 100}%` }}
                />
              </span>
              <span className="text-right tabular-nums text-text-primary">
                {row.count.toLocaleString()}
              </span>
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-2 px-4 py-3">
        <p className="text-xs text-text-secondary">
          {recent === 0
            ? "No applications in the last 14 days"
            : `${recent.toLocaleString()} ${recent === 1 ? "application" : "applications"} in the last 14 days`}
        </p>
        {recent > 0 ? (
          <ChartContainer config={trendConfig} className="aspect-auto h-20 w-full">
            <BarChart data={data.trend} margin={{ left: 0, right: 0, top: 0, bottom: 0 }}>
              <XAxis dataKey="date" hide />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    labelFormatter={(value) => dayLabel(String(value))}
                  />
                }
              />
              <Bar
                dataKey="count"
                fill="var(--color-count)"
                radius={2}
                isAnimationActive={false}
              />
            </BarChart>
          </ChartContainer>
        ) : null}
      </div>
    </div>
  );
}

function RowsSkeleton({ rows }: { rows: number }) {
  return (
    <div className="flex flex-col gap-3 p-4" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-5 w-full" />
      ))}
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-[4.5rem] w-full" />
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

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 p-4 pb-12 md:p-8">
      <header className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-text-primary">
            Overview
          </h1>
          <p className="truncate text-sm text-text-secondary">
            {workspace?.name ?? "All workspaces"}
          </p>
        </div>
        {workspaces.length > 0 ? (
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
              <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
                <div className="flex min-w-0 flex-col gap-6">
                  {data.awaitingJobs.length > 0 ? (
                    <Section
                      title="Awaiting approval"
                      link={
                        data.counts.awaitingApproval > data.awaitingJobs.length
                          ? {
                              href: jobsHref({ stages: data.awaitingStageIds }),
                              label: `See all ${data.counts.awaitingApproval}`,
                            }
                          : undefined
                      }
                    >
                      <JobRows
                        orgSlug={orgSlug}
                        jobs={data.awaitingJobs}
                        stages={data.stages}
                        showWorkspace={!workspace && workspaces.length > 1}
                      />
                    </Section>
                  ) : null}
                  <Section
                    title="Recently updated"
                    link={{ href: jobsHref({}), label: "All jobs" }}
                  >
                    {data.recentJobs.length === 0 ? (
                      <Nothing>
                        No jobs yet.{" "}
                        <Link
                          href={newJobPath(orgSlug, workspaceId)}
                          className="text-text-primary underline underline-offset-4"
                        >
                          Create the first one
                        </Link>
                      </Nothing>
                    ) : (
                      <JobRows
                        orgSlug={orgSlug}
                        jobs={data.recentJobs}
                        stages={data.stages}
                        showWorkspace={!workspace && workspaces.length > 1}
                      />
                    )}
                  </Section>
                  <Section id="tasks" title="Open tasks">
                    <OpenTasks orgSlug={orgSlug} workspaceId={workspaceId} />
                  </Section>
                </div>
                <div className="flex min-w-0 flex-col gap-6">
                  <Section id="applicants" title="New applicants">
                    <NewApplicants orgSlug={orgSlug} data={data} />
                  </Section>
                  <Section title="Candidates by stage">
                    <Candidates data={data} />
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
