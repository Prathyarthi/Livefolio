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
import { CandidateTrackSummary } from "@/features/applications/components/candidate-track";
import type { StageCounts } from "@/features/applications/lib/pipeline";
import { PRIORITY_LABELS, PersonAvatar, PriorityIcon } from "@/features/jobs/components/job-bits";
import { useJobWorkspace } from "@/features/jobs/components/workspace/job-context";
import {
  EMPLOYMENT_TYPE_LABELS,
  WORKPLACE_TYPE_LABELS,
  formatDeadline,
  formatExperienceRange,
  formatSalaryRange,
} from "@/features/jobs/constants/labels";
import type { Person } from "@/features/jobs/api/use-job-board";
import {
  fieldDefFor,
  formatJobFieldValue,
  parseJobFieldDefs,
} from "@/features/jobs/lib/job-fields";
import { textBlocks } from "@/features/jobs/lib/text-blocks";
import { useOrganization } from "@/features/organization/api/use-organization";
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

function labels(requirements: Array<{ label: string }>) {
  return requirements.map((item) => `- ${item.label}`).join("\n");
}

function JobText({
  title,
  text,
  lines,
}: {
  title: string;
  text: string | null;
  lines?: boolean;
}) {
  const blocks = textBlocks(text, { lines });
  if (blocks.length === 0) return null;
  return (
    <section className="flex max-w-[42rem] flex-col gap-2 text-[15px] leading-relaxed text-text-primary">
      <h2 className="text-sm font-semibold">{title}</h2>
      {blocks.map((block, index) =>
        block.type === "text" ? (
          <RichText key={index} as="p" text={block.text} />
        ) : (
          <ul key={index} className="flex list-disc flex-col gap-1 pl-5 marker:text-text-muted">
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>
                <RichText as="span" text={item} />
              </li>
            ))}
          </ul>
        ),
      )}
    </section>
  );
}

export function JobOverviewTab() {
  const { orgSlug, job, canManage } = useJobWorkspace();
  const { data: org } = useOrganization(orgSlug);
  const fieldDefs = parseJobFieldDefs(
    org?.workspaces.find((item) => item.id === job.workspaceId)?.customJobFields,
  );
  const activity = useActivity(orgSlug, job.id);
  const latest = activity.data?.pages[0]?.items.slice(0, 6) ?? [];
  const base = jobPath(orgSlug, job.id);
  const publicUrl = `${getAppOrigin()}/jobs/${job.slug}`;
  const isPublic = job.status === "published" || job.status === "paused";
  const counts: StageCounts = Object.fromEntries(
    job.applicantStages?.map((row) => [row.stage, row.count]) ?? [],
  );
  const hasCandidates = (job._count?.applications ?? 0) > 0;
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
        <RichText
          key={field.label}
          as="span"
          text={formatJobFieldValue(fieldDefFor(fieldDefs, field), field.value)}
        />,
      ]),
    ["Created", day(job.createdAt)],
    ["Published", job.publishedAt && day(job.publishedAt)],
  ];

  return (
    <div className="mx-auto grid w-full max-w-[1200px] items-start gap-8 p-4 pb-12 md:p-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-w-0 flex-col gap-8">
        <section aria-labelledby="job-candidates" className="flex flex-col gap-3">
          <h2 id="job-candidates" className="text-sm font-semibold text-text-primary">
            Candidates
          </h2>
          {hasCandidates ? (
            <CandidateTrackSummary counts={counts} href={`${base}/applicants`} />
          ) : (
            <p className="text-sm text-text-secondary">
              {job.status === "published"
                ? "Nobody has applied yet. Share the public link to get the first candidates."
                : "Candidates can apply once the job is published."}
            </p>
          )}
        </section>
        <JobText title="Description" text={job.description} />
        <JobText title="Responsibilities" text={job.responsibilities} lines />
        <JobText title="Qualifications" text={job.qualifications} lines />
        <JobText title="Benefits" text={job.benefits} lines />
        <JobText title="Required skills" text={labels(required)} lines />
        <JobText title="Preferred skills" text={labels(preferred)} lines />
      </div>

      <aside className="flex min-w-0 flex-col gap-6">
        <section aria-labelledby="job-details">
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <h2 id="job-details" className="text-sm font-semibold text-text-primary">
              Details
            </h2>
            {canManage ? (
              <Link
                href={`${base}/edit`}
                className="text-xs text-text-secondary underline-offset-4 hover:text-text-primary hover:underline"
              >
                Edit job
              </Link>
            ) : null}
          </div>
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
