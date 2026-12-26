"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { RichText } from "@/components/rich-text";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useActivity } from "@/features/activity/api/use-activity";
import { ActivityList } from "@/features/activity/components/activity-list";
import { PRIORITY_LABELS, PersonAvatar, PriorityIcon } from "@/features/jobs/components/job-bits";
import {
  JobRequirementCard,
  JobTextSection,
} from "@/features/jobs/components/job-text-section";
import { useJobWorkspace } from "@/features/jobs/components/workspace/job-context";
import {
  EMPLOYMENT_TYPE_LABELS,
  PIPELINE_STAGES,
  PIPELINE_STAGE_LABELS,
  WORKPLACE_TYPE_LABELS,
  formatDeadline,
  formatExperienceRange,
  formatSalaryRange,
} from "@/features/jobs/constants/labels";
import type { Person } from "@/features/jobs/api/use-job-board";
import { jobPath } from "@/features/organization/lib/paths";
import { getAppOrigin } from "@/lib/domain";

function PersonValue({ person }: { person?: Person | null }) {
  return person ? (
    <span className="flex min-w-0 items-center gap-1.5">
      <PersonAvatar person={person} />
      <span className="truncate">{person.name}</span>
    </span>
  ) : (
    <span className="text-text-muted">Nobody yet</span>
  );
}

function day(value: string) {
  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function JobOverviewTab() {
  const { orgSlug, job } = useJobWorkspace();
  const activity = useActivity(orgSlug, job.id);
  const latest = activity.data?.pages[0]?.items.slice(0, 6) ?? [];
  const base = jobPath(orgSlug, job.id);
  const publicUrl = `${getAppOrigin()}/jobs/${job.slug}`;
  const isPublic = job.status === "published" || job.status === "paused";
  const stageCount = new Map(
    job.applicantStages?.map((row) => [row.stage, row.count] as const),
  );
  const required = job.requirements.filter((item) => item.type === "required");
  const preferred = job.requirements.filter((item) => item.type === "preferred");

  const details: Array<[string, ReactNode]> = [
    ["Recruiter", <PersonValue key="recruiter" person={job.recruiter} />],
    ["Hiring manager", <PersonValue key="manager" person={job.hiringManager} />],
    [
      "Priority",
      <span key="priority" className="flex items-center gap-1.5">
        <PriorityIcon priority={job.priority} />
        {PRIORITY_LABELS[job.priority]}
      </span>,
    ],
    ["Workplace", job.workplaceType && WORKPLACE_TYPE_LABELS[job.workplaceType]],
    ["Employment", job.employmentType && EMPLOYMENT_TYPE_LABELS[job.employmentType]],
    ["Experience", formatExperienceRange(job.experienceMin, job.experienceMax)],
    [
      "Salary",
      formatSalaryRange({
        min: job.salaryMin,
        max: job.salaryMax,
        currency: job.salaryCurrency,
      }),
    ],
    ["Apply by", formatDeadline(job.applicationDeadline)],
    ...(job.customFields ?? [])
      .filter((field) => field.label?.trim() && field.value?.trim())
      .map((field): [string, ReactNode] => [
        field.label,
        <RichText key={field.label} as="span" text={field.value} />,
      ]),
    ["Created", day(job.createdAt)],
    ["Published", job.publishedAt && day(job.publishedAt)],
  ];

  return (
    <div className="mx-auto grid w-full max-w-[1200px] items-start gap-8 p-4 pb-12 md:p-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-w-0 flex-col gap-6">
        <section aria-label="Candidates by stage">
          <ul className="grid grid-cols-3 gap-px overflow-hidden rounded-[var(--radius-lg)] border border-border-default bg-border-default sm:grid-cols-6">
            {PIPELINE_STAGES.filter((stage) => stage !== "rejected").map((stage) => {
              const count = stageCount.get(stage) ?? 0;
              return (
                <li key={stage} className="bg-surface-raised">
                  <Link
                    href={`${base}/applicants`}
                    className="flex flex-col px-3 py-2.5 transition-colors hover:bg-surface-sunken"
                  >
                    <span className="truncate text-xs text-text-secondary">
                      {PIPELINE_STAGE_LABELS[stage]}
                    </span>
                    <span
                      className={
                        count
                          ? "font-semibold tabular-nums text-text-primary"
                          : "font-semibold tabular-nums text-text-muted"
                      }
                    >
                      {count}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
        <JobTextSection title="Description" body={job.description} />
        <JobTextSection title="Responsibilities" body={job.responsibilities} />
        <JobTextSection title="Qualifications" body={job.qualifications} />
        <JobTextSection title="Benefits" body={job.benefits} />
        {required.length > 0 || preferred.length > 0 ? (
          <section className="grid gap-6 sm:grid-cols-2">
            <JobRequirementCard title="Required" items={required.map((item) => item.label)} />
            <JobRequirementCard title="Preferred" items={preferred.map((item) => item.label)} />
          </section>
        ) : null}
      </div>

      <aside className="flex min-w-0 flex-col gap-6">
        <section aria-labelledby="job-details">
          <h2 id="job-details" className="mb-2 text-sm font-semibold text-text-primary">
            Details
          </h2>
          <dl className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
            {details
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-text-secondary">{label}</dt>
                  <dd className="min-w-0 break-words text-text-primary">{value}</dd>
                </div>
              ))}
          </dl>
        </section>
        {isPublic ? (
          <section aria-labelledby="job-link">
            <h2 id="job-link" className="mb-2 text-sm font-semibold text-text-primary">
              Public link
            </h2>
            <div className="flex items-center gap-1 rounded-[var(--radius-md)] border border-border-default py-1 pr-1 pl-3">
              <a
                href={publicUrl}
                target="_blank"
                rel="noreferrer"
                className="min-w-0 flex-1 truncate text-xs text-text-secondary underline-offset-4 hover:text-text-primary hover:underline"
              >
                {publicUrl.replace(/^https?:\/\//, "")}
              </a>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Copy public link"
                onClick={() =>
                  navigator.clipboard.writeText(publicUrl).then(
                    () => toast.success("Link copied"),
                    () => toast.error("Your browser blocked copying."),
                  )
                }
              >
                <Copy aria-hidden />
              </Button>
            </div>
          </section>
        ) : null}
        <section aria-labelledby="job-latest">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="job-latest" className="text-sm font-semibold text-text-primary">
              Latest activity
            </h2>
            {latest.length > 0 ? (
              <Link
                href={`${base}/activity`}
                className="text-xs text-text-secondary underline-offset-4 hover:text-text-primary hover:underline"
              >
                See all
              </Link>
            ) : null}
          </div>
          {activity.isLoading ? (
            <Skeleton className="mt-2 h-24 w-full" />
          ) : latest.length > 0 ? (
            <ActivityList orgSlug={orgSlug} items={latest} />
          ) : (
            <p className="mt-1 text-sm text-text-secondary">
              {activity.isError
                ? "Activity didn't load. Open the Activity tab to try again."
                : "Changes to this job will be listed here."}
            </p>
          )}
        </section>
      </aside>
    </div>
  );
}
