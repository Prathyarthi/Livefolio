"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChartNoAxesColumn } from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Item } from "@/components/ui/item";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PersonAvatar, StageLabel } from "@/features/jobs/components/job-bits";
import { jobFilterParams } from "@/features/jobs/lib/job-filters";
import { useOrganization } from "@/features/organization/api/use-organization";
import { useWorkspaceParam } from "@/features/organization/components/workspace-select";
import {
  PageHeader,
  PageSkeleton,
  QueryError,
} from "@/features/organization/components/workspace-ui";
import { jobPath, orgJobsPath, workflowPath } from "@/features/organization/lib/paths";
import { useReports, type Reports } from "@/features/reports/api/use-reports";
import { PERIOD_LABELS, REPORT_PERIODS, parsePeriod } from "@/features/reports/lib/periods";
import {
  STUCK_AT_LEAST_DAYS,
  STUCK_DEFAULT_DAYS,
  formatDays,
} from "@/features/reports/lib/stage-times";
import { stripRichTextToPlain } from "@/lib/rich-text";
import { cn } from "@/lib/utils";

const LINK = "underline-offset-4 hover:underline";

export function ReportsPage({ orgSlug }: { orgSlug: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const days = parsePeriod(searchParams.get("days"));
  const { workspaces, workspace, isLoading: orgLoading } = useWorkspaceParam(orgSlug);
  const workspaceId = workspace?.id ?? null;
  const { data: org } = useOrganization(orgSlug);
  const allowed = org?.permissions.viewReports ?? false;
  const { data, isLoading, isPlaceholderData, error, refetch } = useReports(
    orgSlug,
    workspaceId,
    days,
    allowed,
  );

  function changePeriod(next: string) {
    if (!next) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set("days", next);
    router.replace(`${pathname}?${params}`, { scroll: false });
  }

  if (isLoading || orgLoading) return <PageSkeleton />;
  if (org && !allowed) {
    return (
      <div className="mx-auto w-full max-w-[1200px] p-4 md:p-8">
        <PageHeader
          title="Reports"
          description="Only owners, admins and recruitment leads can see reports."
        />
      </div>
    );
  }
  const period = `Last ${PERIOD_LABELS[days]}`.replace("1 year", "year");

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-8 p-4 pb-12 md:p-8">
      <PageHeader
        title="Reports"
        description={workspace?.name ?? "All workspaces"}
        actions={
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={String(days)}
            onValueChange={changePeriod}
            aria-label="Period"
          >
            {REPORT_PERIODS.map((value) => (
              <ToggleGroupItem key={value} value={String(value)} className="px-3">
                {PERIOD_LABELS[value]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        }
      />
      {!data ? (
        <QueryError
          error={error}
          fallback="Couldn't load the reports."
          onRetry={() => void refetch()}
        />
      ) : data.jobs === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ChartNoAxesColumn aria-hidden />
            </EmptyMedia>
            <EmptyTitle>Nothing to report yet</EmptyTitle>
            <EmptyDescription>
              Reports fill up by themselves once there are jobs here and they move between stages.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div
          aria-busy={isPlaceholderData}
          className={cn(
            "grid items-start gap-x-12 gap-y-10 transition-opacity lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]",
            isPlaceholderData && "opacity-60",
          )}
        >
          <div className="flex min-w-0 flex-col gap-10">
            <Section title="Time in each stage" note={period}>
              <StageTimes orgSlug={orgSlug} workspaceId={workspaceId} stages={data.stages} />
            </Section>
            <Section title="Stuck jobs" note="Now">
              <StuckJobs
                orgSlug={orgSlug}
                data={data}
                showWorkspace={workspaceId === null && workspaces.length > 1}
              />
            </Section>
          </div>
          <div className="flex min-w-0 flex-col gap-10">
            <Section title="Overdue tasks" note="Now">
              <OverdueTasks orgSlug={orgSlug} overdue={data.overdue} />
            </Section>
            <Section title="Workflows" note={period}>
              <WorkflowRuns orgSlug={orgSlug} workflows={data.workflows} />
            </Section>
          </div>
        </div>
      )}
    </div>
  );
}

function Section({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="min-w-0">
      <div className="flex items-baseline justify-between gap-4 border-b border-border-default pb-2">
        <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
        <p className="text-[13px] text-text-muted">{note}</p>
      </div>
      {children}
    </section>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="py-3 text-[13px] text-text-secondary">{children}</p>;
}

const HEAD = "h-9 text-[13px] font-normal text-text-muted";

function StageTimes({
  orgSlug,
  workspaceId,
  stages,
}: {
  orgSlug: string;
  workspaceId: string | null;
  stages: Reports["stages"];
}) {
  const longest = Math.max(...stages.map((stage) => stage.usualDays ?? 0), 1);
  return (
    <>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={cn(HEAD, "pl-0")}>Stage</TableHead>
            <TableHead className={HEAD}>Usual time</TableHead>
            <TableHead className={cn(HEAD, "text-right")}>Moved on</TableHead>
            <TableHead className={cn(HEAD, "pr-0 text-right")}>There now</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {stages.map((stage) => (
            <TableRow key={stage.stageId} className="hover:bg-transparent">
              <TableCell className="max-w-40 py-3 pl-0">
                <StageLabel name={stage.name} status={stage.status} className="max-w-full" />
              </TableCell>
              <TableCell className="w-1/2 py-3">
                {stage.usualDays === null ? (
                  <span className="text-[13px] text-text-muted">No job has left it yet</span>
                ) : (
                  <span className="flex items-center gap-3">
                    <span className="hidden h-2 min-w-0 flex-1 sm:block" aria-hidden>
                      <span
                        className="block h-full min-w-1 rounded-full bg-[var(--chart-1)]"
                        style={{ width: `${(stage.usualDays / longest) * 100}%` }}
                      />
                    </span>
                    <span className="shrink-0 text-sm text-text-primary sm:w-28">
                      {formatDays(stage.usualDays)}
                    </span>
                  </span>
                )}
              </TableCell>
              <TableCell className="py-3 text-right tabular-nums text-text-secondary">
                {stage.stays}
              </TableCell>
              <TableCell className="py-3 pr-0 text-right tabular-nums">
                {stage.jobsNow > 0 ? (
                  <Link
                    href={`${orgJobsPath(orgSlug)}?${jobFilterParams({ workspace: workspaceId, stages: [stage.stageId] })}`}
                    aria-label={`${stage.jobsNow} in ${stage.name}, show them`}
                    className={cn("text-text-primary", LINK)}
                  >
                    {stage.jobsNow}
                  </Link>
                ) : (
                  <span className="text-text-muted">0</span>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Note>Half of the jobs that moved on were faster than the usual time, half were slower.</Note>
    </>
  );
}

function StuckJobs({
  orgSlug,
  data,
  showWorkspace,
}: {
  orgSlug: string;
  data: Reports;
  showWorkspace: boolean;
}) {
  const more = data.stuckTotal - data.stuck.length;
  return (
    <>
      {data.stuck.length > 0 ? (
        <ul className="divide-y divide-border-default border-b border-border-default">
          {data.stuck.map((job) => {
            const about = [
              ...(showWorkspace ? [job.workspace] : []),
              job.recruiter ?? "No recruiter",
            ];
            return (
              <li key={job.id}>
                <Item asChild className="-mx-2 flex-nowrap gap-3 border-0 px-2 py-2.5">
                  <Link href={jobPath(orgSlug, job.id)}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-text-primary">
                        {stripRichTextToPlain(job.title)}
                      </span>
                      <span className="block truncate text-[13px] text-text-secondary">
                        {about.join(", ")}
                      </span>
                    </span>
                    <StageLabel
                      name={job.stage}
                      status={job.status}
                      className="w-24 shrink-0 sm:w-32"
                    />
                    <span className="w-16 shrink-0 text-right text-[13px] tabular-nums text-text-primary">
                      {formatDays(job.days)}
                    </span>
                  </Link>
                </Item>
              </li>
            );
          })}
        </ul>
      ) : null}
      <Note>
        {data.stuck.length === 0 ? "No job is stuck. " : more > 0 ? `${more} more. ` : ""}
        A job counts as stuck after twice the usual time in its stage, and at least{" "}
        {STUCK_AT_LEAST_DAYS} days. With too little history, that is {STUCK_DEFAULT_DAYS} days.
      </Note>
    </>
  );
}

function dueLabel(date: string) {
  return new Date(`${date.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function OverdueTasks({ orgSlug, overdue }: { orgSlug: string; overdue: Reports["overdue"] }) {
  if (overdue.length === 0) return <Note>Nobody has overdue tasks.</Note>;
  return (
    <Accordion type="multiple">
      {overdue.map(({ person, total, tasks }) => (
        <AccordionItem key={person?.id ?? "nobody"} value={person?.id ?? "nobody"}>
          <AccordionTrigger className="items-center gap-3 py-2.5 hover:no-underline">
            <span className="flex min-w-0 flex-1 items-center gap-2.5">
              {person ? <PersonAvatar person={person} className="size-6" /> : null}
              <span className="truncate text-sm font-medium text-text-primary">
                {person?.name ?? "Nobody assigned"}
              </span>
            </span>
            <span className="text-sm font-normal tabular-nums text-text-secondary">{total}</span>
          </AccordionTrigger>
          <AccordionContent className="pb-3">
            <ul className="flex flex-col gap-2.5">
              {tasks.map((task) => (
                <li key={task.id} className="flex items-baseline gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-text-primary">{task.title}</span>
                    {task.job ? (
                      <Link
                        href={jobPath(orgSlug, task.job.id, "tasks")}
                        className={cn("block truncate text-[13px] text-text-secondary", LINK)}
                      >
                        {stripRichTextToPlain(task.job.title)}
                      </Link>
                    ) : null}
                  </span>
                  <span className="shrink-0 text-[13px] text-danger">{dueLabel(task.dueDate)}</span>
                </li>
              ))}
              {total > tasks.length ? (
                <li className="text-[13px] text-text-secondary">{total - tasks.length} more</li>
              ) : null}
            </ul>
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}

function WorkflowRuns({
  orgSlug,
  workflows,
}: {
  orgSlug: string;
  workflows: Reports["workflows"];
}) {
  if (workflows.length === 0) return <Note>No workflow has run in this period.</Note>;
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className={cn(HEAD, "pl-0")}>Workflow</TableHead>
          <TableHead className={cn(HEAD, "text-right")}>Runs</TableHead>
          <TableHead className={cn(HEAD, "pr-0 text-right")}>Failed</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {workflows.map((workflow) => (
          <TableRow key={workflow.id} className="hover:bg-transparent">
            <TableCell className="w-full max-w-0 truncate py-3 pl-0">
              {workflow.canOpen ? (
                <Link
                  href={workflowPath(orgSlug, workflow.id)}
                  className={cn("text-text-primary", LINK)}
                >
                  {workflow.name}
                </Link>
              ) : (
                <span className="text-text-primary">{workflow.name}</span>
              )}
            </TableCell>
            <TableCell className="py-3 text-right tabular-nums text-text-secondary">
              {workflow.runs}
            </TableCell>
            <TableCell
              className={cn(
                "py-3 pr-0 text-right tabular-nums",
                workflow.failed > 0 ? "text-danger" : "text-text-muted",
              )}
            >
              {workflow.failed}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
