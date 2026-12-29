"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CandidateTrack } from "@/features/applications/components/candidate-track";
import { Board } from "@/features/board/components/board";
import {
  useJobBoard,
  type JobCard,
  type JobChanges,
  type JobStage,
} from "@/features/jobs/api/use-job-board";
import {
  PRIORITY_LABELS,
  PersonAvatar,
  PriorityIcon,
  StatusDot,
} from "@/features/jobs/components/job-bits";
import { JobMenu } from "@/features/jobs/components/job-menu";
import type { JobFilters } from "@/features/jobs/lib/job-filters";
import type { OrgMember } from "@/features/organization/api/use-organization";
import { QueryError } from "@/features/organization/components/workspace-ui";
import { jobPath, newJobPath } from "@/features/organization/lib/paths";
import { localDay } from "@/features/tasks/lib/tasks";
import { stripRichTextToPlain } from "@/lib/rich-text";
import { cn } from "@/lib/utils";

const PER_STAGE = 30;
const MAX_PER_STAGE = 500;

export function JobsBoard({
  orgSlug,
  filters,
  stages,
  members,
  canManage,
  showWorkspace,
  onChange,
}: {
  orgSlug: string;
  filters: JobFilters;
  stages: readonly JobStage[];
  members: readonly OrgMember[] | undefined;
  canManage: boolean;
  showWorkspace: boolean;
  onChange: (job: JobCard, changes: JobChanges) => Promise<boolean>;
}) {
  const [perStage, setPerStage] = useState(PER_STAGE);
  const { data, isLoading, isFetching, error, refetch } = useJobBoard(orgSlug, {
    filters,
    perStage,
  });

  if (isLoading) return <BoardSkeleton />;
  if (error && !data) {
    return (
      <QueryError
        error={error}
        fallback="Couldn't load the board."
        onRetry={() => void refetch()}
      />
    );
  }
  const columns = data?.columns ?? [];
  const firstStageId = columns[0]?.id;

  return (
    <Board<JobCard>
      label="Jobs by stage"
      className="flex-1"
      columns={columns.map((column) => {
        const hidden = column.count - column.jobs.length;
        return {
          id: column.id,
          name: column.name,
          icon: <StatusDot status={column.category} />,
          count: column.count,
          limit: column.jobLimit,
          items: column.jobs,
          action:
            canManage && column.id === firstStageId ? (
              <Button variant="ghost" size="icon-xs" asChild>
                <Link
                  href={newJobPath(orgSlug, filters.workspace)}
                  aria-label={`New job in ${column.name}`}
                >
                  <Plus aria-hidden />
                </Link>
              </Button>
            ) : undefined,
          footer:
            hidden > 0 && perStage < MAX_PER_STAGE ? (
              <Button
                variant="ghost"
                size="xs"
                className="w-full font-sans"
                disabled={isFetching}
                onClick={() => setPerStage((value) => Math.min(value * 3, MAX_PER_STAGE))}
              >
                Show {hidden} more
              </Button>
            ) : undefined,
        };
      })}
      itemLabel={(job) => stripRichTextToPlain(job.title)}
      canMove={() => canManage}
      onMove={({ item, toColumnId, afterId }) =>
        onChange(item, {
          ...(toColumnId === item.stageId ? {} : { stageId: toColumnId }),
          afterId,
        })
      }
      emptyText="No jobs"
      renderCard={(job) => (
        <JobBoardCard
          orgSlug={orgSlug}
          job={job}
          stages={stages}
          members={members}
          canManage={canManage}
          showWorkspace={showWorkspace}
          onChange={(changes) => void onChange(job, changes)}
        />
      )}
    />
  );
}

function JobBoardCard({
  orgSlug,
  job,
  stages,
  members,
  canManage,
  showWorkspace,
  onChange,
}: {
  orgSlug: string;
  job: JobCard;
  stages: readonly JobStage[];
  members: readonly OrgMember[] | undefined;
  canManage: boolean;
  showWorkspace: boolean;
  onChange: (changes: JobChanges) => void;
}) {
  const details = [showWorkspace ? job.workspace.name : null, job.department, job.location]
    .filter((value, index, all) => value && all.indexOf(value) === index)
    .join(", ");
  const deadline = job.applicationDeadline;
  const closing =
    deadline && job.status === "published" && deadline.slice(0, 10) >= localDay()
      ? new Date(deadline).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          timeZone: "UTC",
        })
      : null;
  const candidates = job._count.applications;
  const waiting = job.pipeline?.new ?? 0;
  const tasks = job._count.tasks;
  const people = [
    job.recruiter && { person: job.recruiter, role: "Recruiter" },
    job.hiringManager &&
      job.hiringManager.id !== job.recruiter?.id && {
        person: job.hiringManager,
        role: "Hiring manager",
      },
  ].filter((entry) => entry !== null && entry !== false);
  const hasFooter =
    job.priority !== "none" || tasks > 0 || closing !== null || people.length > 0;

  return (
    <article className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-border-default bg-surface-raised p-3 transition-colors hover:border-border-strong">
      <div className="flex items-start gap-1">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <Link
            href={jobPath(orgSlug, job.id)}
            draggable={false}
            className="line-clamp-2 text-sm leading-snug font-semibold text-text-primary underline-offset-4 hover:underline"
          >
            {stripRichTextToPlain(job.title)}
          </Link>
          {details ? (
            <p className="truncate text-[13px] text-text-secondary">{details}</p>
          ) : null}
        </div>
        <JobMenu
          orgSlug={orgSlug}
          job={job}
          stages={stages}
          members={members}
          canManage={canManage}
          onChange={onChange}
          className="-mt-1 -mr-1.5"
        />
      </div>
      {candidates > 0 ? (
        <div className="flex flex-col gap-1.5">
          <CandidateTrack counts={job.pipeline ?? {}} />
          <p className="flex justify-between gap-2 text-[13px] text-text-secondary">
            <span>
              {candidates} {candidates === 1 ? "candidate" : "candidates"}
            </span>
            {waiting > 0 ? (
              <span className="font-medium text-text-primary">{waiting} to review</span>
            ) : null}
          </p>
        </div>
      ) : null}
      {hasFooter ? (
        <div className="flex min-h-5 items-center gap-3 text-[13px] text-text-secondary">
          {job.priority !== "none" ? (
            <span
              className={cn(
                "flex items-center gap-1.5",
                job.priority === "urgent" && "font-medium text-danger",
              )}
            >
              <PriorityIcon priority={job.priority} />
              <span className="sr-only">Priority:</span>
              {PRIORITY_LABELS[job.priority]}
            </span>
          ) : null}
          {tasks > 0 ? (
            <span className="whitespace-nowrap">
              {tasks} {tasks === 1 ? "task" : "tasks"}
            </span>
          ) : null}
          {closing ? <span className="truncate">Closes {closing}</span> : null}
          <span className="ml-auto flex -space-x-1">
            {people.map(({ person, role }) => (
              <span key={role} title={`${role}: ${person.name}`}>
                <PersonAvatar person={person} className="ring-2 ring-surface-raised" />
              </span>
            ))}
          </span>
        </div>
      ) : null}
    </article>
  );
}

function BoardSkeleton() {
  return (
    <div className="flex flex-1 gap-3 overflow-hidden" aria-busy="true" aria-label="Loading">
      {[3, 2, 3, 1, 1].map((cards, index) => (
        <div
          key={index}
          className={cn(
            "flex w-[17rem] shrink-0 flex-col gap-2 rounded-[var(--radius-lg)] bg-surface-sunken p-2",
          )}
        >
          <Skeleton className="h-6 w-28" />
          {Array.from({ length: cards }, (_, card) => (
            <Skeleton key={card} className="h-24 w-full" />
          ))}
        </div>
      ))}
    </div>
  );
}
