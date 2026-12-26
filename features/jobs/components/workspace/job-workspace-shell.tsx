"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { BrandButton, Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useJobOptions } from "@/features/jobs/api/use-job-board";
import { useJob } from "@/features/jobs/api/use-jobs";
import { StageLabel, StatusDot } from "@/features/jobs/components/job-bits";
import { JobChangeItems, JobMenu, assignablePeople } from "@/features/jobs/components/job-menu";
import { useJobActions } from "@/features/jobs/components/use-job-actions";
import { JobWorkspaceProvider } from "@/features/jobs/components/workspace/job-context";
import { JOB_STATUS_LABELS } from "@/features/jobs/constants/labels";
import { useOrgMembers, useOrganization } from "@/features/organization/api/use-organization";
import { CompanyProfileRequiredBanner } from "@/features/organization/components/company-profile-required-banner";
import { PageSkeleton, QueryError } from "@/features/organization/components/workspace-ui";
import { jobPath, orgJobsPath } from "@/features/organization/lib/paths";
import { useTasks } from "@/features/tasks/api/use-tasks";
import { useJobWorkflows } from "@/features/workflows/api/use-workflows";
import { ApprovalBars } from "@/features/workflows/components/approval-bar";
import { isFinalApiError } from "@/lib/api-request";
import { stripRichTextToPlain } from "@/lib/rich-text";
import { cn } from "@/lib/utils";

export function JobWorkspaceShell({
  orgSlug,
  jobId,
  children,
}: {
  orgSlug: string;
  jobId: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const base = jobPath(orgSlug, jobId);
  const { data: job, isLoading, error, refetch } = useJob(jobId);
  const org = useOrganization(orgSlug);
  const options = useJobOptions(orgSlug);
  const { data: members } = useOrgMembers(orgSlug);
  const stages = options.data?.stages ?? [];
  const actions = useJobActions(orgSlug, stages);
  const { data: tasks } = useTasks(orgSlug, { jobId });
  const { data: workflows } = useJobWorkflows(orgSlug, jobId);

  // A candidate's page and the comparison are about people, with their own headers.
  if (pathname.startsWith(`${base}/applicants/`)) return children;

  if (isLoading || org.isLoading) return <PageSkeleton />;
  // An id from another company's job must not open under this one's address.
  if (!job || !org.data || job.organization.slug !== orgSlug) {
    const missing = Boolean(job && org.data) || isFinalApiError(error);
    return (
      <div className="flex flex-col items-start gap-4 p-4 md:p-8">
        {missing ? (
          <>
            <h1 className="text-xl font-semibold text-text-primary">Job not found</h1>
            <p className="text-sm text-text-secondary">
              It may have been deleted, or it&apos;s in a workspace you aren&apos;t in.
            </p>
          </>
        ) : (
          <QueryError
            error={error ?? org.error}
            fallback="Couldn't load this job."
            onRetry={() => void Promise.all([refetch(), org.refetch()])}
            className="w-full"
          />
        )}
        <Button asChild variant="outline" size="sm">
          <Link href={orgJobsPath(orgSlug)}>All jobs</Link>
        </Button>
      </div>
    );
  }

  const canManage = org.data.permissions.manageJobs;
  const applications = job._count?.applications ?? 0;
  const openTasks = tasks?.filter((task) => task.status !== "done").length ?? 0;
  // The server refuses to publish until these are answered.
  const needsApproval = Boolean(
    workflows?.runs.some((run) => !run.applicationId && run.approvals.length > 0),
  );
  const stageName = job.stage?.name ?? JOB_STATUS_LABELS[job.status];
  const menuJob = {
    id: job.id,
    title: job.title,
    slug: job.slug,
    status: job.status,
    stageId: job.stageId,
    priority: job.priority,
    recruiter: job.recruiter ?? null,
    hiringManager: job.hiringManager ?? null,
    workspace: { id: job.workspaceId },
    _count: { applications },
  };
  const change = (changes: Parameters<typeof actions.change>[1]) =>
    actions.change(job, changes);

  const tabs = [
    { label: "Overview", href: base },
    { label: "Candidates", href: `${base}/applicants`, count: applications },
    { label: "Tasks", href: `${base}/tasks`, count: openTasks },
    { label: "Workflows", href: `${base}/workflows` },
    { label: "Activity", href: `${base}/activity` },
    ...(canManage ? [{ label: "Edit", href: `${base}/edit` }] : []),
  ];

  return (
    <JobWorkspaceProvider
      value={{
        orgSlug,
        job,
        stages,
        people: assignablePeople(members, job.workspaceId),
        canManage,
        change,
      }}
    >
      <div className="border-b border-border-default">
        <div className="mx-auto w-full max-w-[1200px] px-4 pt-5 md:px-8">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-xl font-semibold tracking-tight break-words text-text-primary">
                {stripRichTextToPlain(job.title)}
              </h1>
              <p className="text-sm text-text-secondary">
                {[job.workspace?.name, job.department, job.location]
                  .filter((value, index, all) => value && all.indexOf(value) === index)
                  .join(", ")}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {canManage ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="border border-border-default font-sans"
                      aria-label={`Stage: ${stageName}`}
                    >
                      <StatusDot status={job.status} />
                      {stageName}
                      <ChevronDown aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-44">
                    <JobChangeItems
                      kind="stage"
                      stages={stages}
                      people={[]}
                      current={menuJob}
                      onChange={(changes) => void change(changes)}
                    />
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <StageLabel name={stageName} status={job.status} className="px-2 text-sm" />
              )}
              {canManage && job.status !== "published" && !needsApproval ? (
                <BrandButton onClick={() => void change({ status: "published" })}>
                  {job.status === "paused" ? "Resume" : job.status === "closed" ? "Reopen" : "Publish"}
                </BrandButton>
              ) : null}
              <JobMenu
                orgSlug={orgSlug}
                job={menuJob}
                stages={stages}
                members={members}
                canManage={canManage}
                onChange={(changes) => void change(changes)}
                onJobPage
                className="size-9"
              />
            </div>
          </div>
          <nav aria-label="Job" className="-mx-4 mt-3 overflow-x-auto px-4 md:mx-0 md:px-0">
            <ul className="flex w-max gap-5">
              {tabs.map((tab) => {
                const active = pathname === tab.href;
                return (
                  <li key={tab.href}>
                    <Link
                      href={tab.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex h-10 items-center gap-1.5 border-b-2 text-sm transition-colors",
                        active
                          ? "border-text-primary font-medium text-text-primary"
                          : "border-transparent text-text-secondary hover:text-text-primary",
                      )}
                    >
                      {tab.label}
                      {tab.count ? (
                        <span className="text-xs tabular-nums text-text-muted">{tab.count}</span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </div>
      <ApprovalBars orgSlug={orgSlug} jobId={jobId} stages={stages} />
      {canManage && job.status !== "published" && job.status !== "paused" ? (
        <div className="mx-auto w-full max-w-[1200px] px-4 pt-5 empty:hidden md:px-8">
          <CompanyProfileRequiredBanner orgSlug={orgSlug} organization={org.data} />
        </div>
      ) : null}
      {children}
      {actions.dialog}
    </JobWorkspaceProvider>
  );
}
