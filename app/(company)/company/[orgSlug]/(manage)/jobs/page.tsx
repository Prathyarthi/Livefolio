"use client";

import {
  JobStatusBadge,
  ListSkeleton,
  QueryError,
} from "@/features/organization/components/workspace-ui";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ExternalLink, Plus } from "lucide-react";
import { BrandButton, Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RichText } from "@/components/rich-text";
import { useOrgJobs } from "@/features/jobs/api/use-jobs";
import {
  EMPLOYMENT_TYPE_LABELS,
  JOB_STATUS_LABELS,
  WORKPLACE_TYPE_LABELS,
  formatJobMeta,
  formatSalaryRange,
} from "@/features/jobs/constants/labels";
import {
  WorkspaceSelect,
  useWorkspaceParam,
} from "@/features/organization/components/workspace-select";
import { jobPath, newJobPath } from "@/features/organization/lib/paths";
import { getAppOrigin } from "@/lib/domain";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "published", label: "Published" },
  { id: "draft", label: "Drafts" },
  { id: "paused", label: "Paused" },
  { id: "closed", label: "Closed" },
] as const;

export default function CompanyJobsPage() {
  const params = useParams<{ orgSlug: string }>();
  const orgSlug = params.orgSlug;
  const { workspaces, workspace, setWorkspaceId, isLoading: orgLoading } =
    useWorkspaceParam(orgSlug);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const {
    data: jobs,
    isLoading: jobsLoading,
    error,
    refetch,
  } = useOrgJobs(orgLoading ? undefined : orgSlug, {
    status: filter === "all" ? undefined : filter,
    workspaceId: workspace?.id,
  });
  const isLoading = orgLoading || jobsLoading;

  const origin = useMemo(() => getAppOrigin(), []);

  return (
    <div className="mx-auto w-full max-w-[1200px] space-y-6 p-4 md:p-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="font-mono text-xs uppercase tracking-wider text-text-secondary">Jobs</p>
          <h1 className="text-2xl font-semibold tracking-tight text-text-primary md:text-3xl">Open roles</h1>
          <p className="text-body-sm text-text-secondary">
            Create, publish, and share jobs. Applicants apply with their
            Livefolio.
          </p>
        </div>
        <BrandButton asChild>
          <Link href={newJobPath(orgSlug, workspace?.id)}>
            <Plus className="h-4 w-4" />
            Create job
          </Link>
        </BrandButton>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        {workspaces.length > 1 ? (
          <WorkspaceSelect
            workspaces={workspaces}
            value={workspace?.id ?? null}
            onChange={setWorkspaceId}
            allowAll
            className="h-8 w-48"
          />
        ) : null}
        {FILTERS.map((item) => (
          <Button
            key={item.id}
            size="sm"
            variant={filter === item.id ? "default" : "outline"}
            onClick={() => setFilter(item.id)}
          >
            {item.label}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <ListSkeleton rows={3} />
      ) : error ? (
        <QueryError
          error={error}
          fallback="Couldn't load jobs."
          onRetry={() => void refetch()}
        />
      ) : !jobs || jobs.length === 0 ? (
        <div className="flex flex-col items-center rounded-[var(--radius-lg)] border border-border-default bg-surface-raised px-6 py-12 text-center">
          <h2 className="text-h3 text-text-primary">No jobs in this view</h2>
          <p className="mt-1 text-body-sm text-text-secondary">
            Create a job draft, then publish when you&apos;re ready.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border-default rounded-[var(--radius-lg)] border border-border-default bg-surface-raised">
          {jobs.map((job) => (
            <li
              key={job.id}
              className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={jobPath(orgSlug, job.id)}
                    className="truncate font-medium text-text-primary hover:underline"
                  >
                    <RichText as="span" text={job.title} />
                  </Link>
                  <JobStatusBadge status={job.status} label={JOB_STATUS_LABELS[job.status] ?? job.status} />
                </div>
                <p className="text-body-sm text-text-secondary">
                  {formatJobMeta([
                    workspaces.length > 1 ? (job.workspace?.name ?? null) : null,
                    job.location,
                    job.employmentType
                      ? EMPLOYMENT_TYPE_LABELS[job.employmentType]
                      : null,
                    job.workplaceType
                      ? WORKPLACE_TYPE_LABELS[job.workplaceType]
                      : null,
                    formatSalaryRange({
                      min: job.salaryMin,
                      max: job.salaryMax,
                      currency: job.salaryCurrency,
                    }),
                    `${job._count?.applications ?? 0} applicants`,
                  ])}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" asChild>
                  <Link href={jobPath(orgSlug, job.id, "applicants")}>
                    Applicants ({job._count?.applications ?? 0})
                  </Link>
                </Button>
                {(job.status === "published" || job.status === "paused") && (
                  <Button variant="outline" size="sm" asChild>
                    <Link href={`/jobs/${job.slug}`} target="_blank">
                      <ExternalLink className="h-3.5 w-3.5" />
                      Public page
                    </Link>
                  </Button>
                )}
                <Button variant="outline" size="sm" asChild>
                  <Link href={jobPath(orgSlug, job.id)}>
                    Manage
                  </Link>
                </Button>
              </div>
              {(job.status === "published" || job.status === "paused") && (
                <p className="w-full truncate text-mono text-xs text-text-muted">
                  {origin}/jobs/{job.slug}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
