"use client";

import Link from "next/link";
import { Check, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { JobCard, JobChanges, JobStage, Person } from "@/features/jobs/api/use-job-board";
import {
  PRIORITY_LABELS,
  PersonAvatar,
  PriorityIcon,
  StatusDot,
} from "@/features/jobs/components/job-bits";
import { JOB_PRIORITIES } from "@/features/jobs/lib/stages";
import type { OrgMember } from "@/features/organization/api/use-organization";
import { jobPath } from "@/features/organization/lib/paths";
import { canManageOrganization } from "@/features/organization/lib/permissions";
import { getAppOrigin } from "@/lib/domain";
import { stripRichTextToPlain } from "@/lib/rich-text";

export const JOB_CHANGE_KINDS = ["stage", "priority", "recruiter", "manager"] as const;
export type JobChangeKind = (typeof JOB_CHANGE_KINDS)[number];

export const JOB_CHANGE_LABELS: Record<JobChangeKind, string> = {
  stage: "Stage",
  priority: "Priority",
  recruiter: "Recruiter",
  manager: "Hiring manager",
};

/** People who can be put on a job. Owners and admins are in every workspace. */
export function assignablePeople(
  members: readonly OrgMember[] | undefined,
  workspaceId?: string,
): Person[] {
  return (members ?? [])
    .filter(
      (member) =>
        !workspaceId ||
        canManageOrganization(member.role) ||
        member.workspaceIds.includes(workspaceId),
    )
    .map((member) => ({
      id: member.user.id,
      name: member.user.name?.trim() || member.user.email,
      avatar: member.user.avatar,
    }));
}

/** The choices for one kind of change, for a menu or a submenu. */
export function JobChangeItems({
  kind,
  stages,
  people,
  current,
  onChange,
}: {
  kind: JobChangeKind;
  stages: readonly JobStage[];
  people: readonly Person[];
  current?: Pick<JobCard, "stageId" | "priority" | "recruiter" | "hiringManager">;
  onChange: (changes: Omit<JobChanges, "afterId">) => void;
}) {
  if (kind === "stage") {
    return stages.map((stage) => (
      <DropdownMenuItem
        key={stage.id}
        disabled={current?.stageId === stage.id}
        onSelect={() => onChange({ stageId: stage.id })}
      >
        <StatusDot status={stage.category} />
        {stage.name}
        {current?.stageId === stage.id ? <Check className="ml-auto" aria-hidden /> : null}
      </DropdownMenuItem>
    ));
  }
  if (kind === "priority") {
    return JOB_PRIORITIES.map((priority) => (
      <DropdownMenuItem
        key={priority}
        disabled={current?.priority === priority}
        onSelect={() => onChange({ priority })}
      >
        <PriorityIcon priority={priority} />
        {PRIORITY_LABELS[priority]}
        {current?.priority === priority ? <Check className="ml-auto" aria-hidden /> : null}
      </DropdownMenuItem>
    ));
  }
  const field = kind === "recruiter" ? "recruiterId" : "hiringManagerId";
  const assigned = kind === "recruiter" ? current?.recruiter : current?.hiringManager;
  return (
    <>
      {people.map((person) => (
        <DropdownMenuItem
          key={person.id}
          disabled={assigned?.id === person.id}
          onSelect={() => onChange({ [field]: person.id })}
        >
          <PersonAvatar person={person} />
          <span className="truncate">{person.name}</span>
          {assigned?.id === person.id ? <Check className="ml-auto" aria-hidden /> : null}
        </DropdownMenuItem>
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        disabled={current !== undefined && !assigned}
        onSelect={() => onChange({ [field]: null })}
      >
        Unassign
      </DropdownMenuItem>
    </>
  );
}

/** What the menu needs, so a full job works as well as a card. */
export type JobMenuJob = Pick<
  JobCard,
  "id" | "title" | "slug" | "status" | "stageId" | "priority" | "recruiter" | "hiringManager"
> & { workspace: { id: string }; _count: { applications: number } };

export function JobMenu({
  orgSlug,
  job,
  stages,
  members,
  canManage,
  onChange,
  onJobPage = false,
  className,
}: {
  orgSlug: string;
  job: JobMenuJob;
  stages: readonly JobStage[];
  members: readonly OrgMember[] | undefined;
  canManage: boolean;
  onChange: (changes: JobChanges) => void;
  /** Leaves out the links to the page it is already on. */
  onJobPage?: boolean;
  className?: string;
}) {
  const people = assignablePeople(members, job.workspace.id);
  const isPublic = job.status === "published" || job.status === "paused";

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${getAppOrigin()}/jobs/${job.slug}`);
      toast.success("Link copied");
    } catch {
      toast.error("Your browser blocked copying. Open the public page instead.");
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          className={className}
          aria-label={`Actions for ${stripRichTextToPlain(job.title)}`}
        >
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {onJobPage ? null : (
          <>
            <DropdownMenuItem asChild>
              <Link href={jobPath(orgSlug, job.id)}>Open job</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={jobPath(orgSlug, job.id, "applicants")}>
                View candidates ({job._count.applications})
              </Link>
            </DropdownMenuItem>
          </>
        )}
        {isPublic ? (
          <>
            <DropdownMenuItem asChild>
              <Link href={`/jobs/${job.slug}`} target="_blank">
                View public page
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void copyLink()}>
              Copy public link
            </DropdownMenuItem>
          </>
        ) : null}
        {canManage ? (
          <>
            {onJobPage && !isPublic ? null : <DropdownMenuSeparator />}
            {JOB_CHANGE_KINDS.map((kind) => (
              <DropdownMenuSub key={kind}>
                <DropdownMenuSubTrigger>{JOB_CHANGE_LABELS[kind]}</DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="max-h-80 max-w-64 overflow-y-auto">
                  <JobChangeItems
                    kind={kind}
                    stages={stages}
                    people={people}
                    current={job}
                    onChange={onChange}
                  />
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            ))}
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
