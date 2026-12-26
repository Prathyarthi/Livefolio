"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ChevronDown, Columns3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CandidateTrack } from "@/features/applications/components/candidate-track";
import {
  useJobSearch,
  type JobCard,
  type JobChanges,
  type JobStage,
  type Person,
} from "@/features/jobs/api/use-job-board";
import {
  PRIORITY_LABELS,
  PersonAvatar,
  PriorityIcon,
  StageLabel,
} from "@/features/jobs/components/job-bits";
import {
  JOB_CHANGE_KINDS,
  JOB_CHANGE_LABELS,
  JobChangeItems,
  JobMenu,
  assignablePeople,
} from "@/features/jobs/components/job-menu";
import { JOB_STATUS_LABELS } from "@/features/jobs/constants/labels";
import {
  formatJobFieldValue,
  parseJobFieldValues,
  type JobFieldDef,
} from "@/features/jobs/lib/job-fields";
import type { JobFilters, JobSort } from "@/features/jobs/lib/job-filters";
import { formatRelativeTime } from "@/features/notifications/lib/time";
import type { OrgMember } from "@/features/organization/api/use-organization";
import { ListSkeleton, QueryError } from "@/features/organization/components/workspace-ui";
import { jobPath } from "@/features/organization/lib/paths";
import { stripRichTextToPlain } from "@/lib/rich-text";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 25;

type Column = {
  id: string;
  label: string;
  sort?: JobSort;
  numeric?: boolean;
  /** Off until someone turns it on. */
  hidden?: boolean;
  cell: (job: JobCard, stageName: (job: JobCard) => string) => ReactNode;
};

function shortDate(value: string | null) {
  if (!value) return null;
  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function PersonCell({ person }: { person: Person | null }) {
  if (!person) return null;
  return (
    <span className="flex max-w-40 items-center gap-1.5">
      <PersonAvatar person={person} />
      <span className="truncate">{person.name}</span>
    </span>
  );
}

const COLUMNS: Column[] = [
  {
    id: "stage",
    label: "Stage",
    sort: "stage",
    cell: (job, stageName) => <StageLabel name={stageName(job)} status={job.status} />,
  },
  {
    id: "priority",
    label: "Priority",
    cell: (job) =>
      job.priority === "none" ? null : (
        <span className="flex items-center gap-1.5">
          <PriorityIcon priority={job.priority} />
          {PRIORITY_LABELS[job.priority]}
        </span>
      ),
  },
  {
    id: "recruiter",
    label: "Recruiter",
    cell: (job) => <PersonCell person={job.recruiter} />,
  },
  {
    id: "manager",
    label: "Hiring manager",
    hidden: true,
    cell: (job) => <PersonCell person={job.hiringManager} />,
  },
  { id: "department", label: "Department", cell: (job) => job.department },
  { id: "workspace", label: "Workspace", hidden: true, cell: (job) => job.workspace.name },
  { id: "location", label: "Location", hidden: true, cell: (job) => job.location },
  {
    id: "applicants",
    label: "Candidates",
    sort: "applicants",
    cell: (job) =>
      job._count.applications > 0 ? (
        <span className="flex items-center gap-2.5">
          <span className="w-5 text-right tabular-nums text-text-primary">
            {job._count.applications}
          </span>
          <CandidateTrack counts={job.pipeline ?? {}} className="w-24" />
        </span>
      ) : null,
  },
  {
    id: "tasks",
    label: "Open tasks",
    numeric: true,
    cell: (job) => job._count.tasks || null,
  },
  {
    id: "deadline",
    label: "Deadline",
    sort: "deadline",
    hidden: true,
    cell: (job) => shortDate(job.applicationDeadline),
  },
  {
    id: "created",
    label: "Created",
    sort: "created",
    hidden: true,
    cell: (job) => shortDate(job.createdAt),
  },
  {
    id: "activity",
    label: "Last activity",
    sort: "activity",
    cell: (job) => formatRelativeTime(job.lastActivityAt),
  },
];

/** The workspace's own fields, as columns people can turn on. */
function fieldColumns(fields: readonly JobFieldDef[]): Column[] {
  return fields.map((field) => ({
    id: `field:${field.id}`,
    label: field.label,
    hidden: true,
    numeric: field.type === "number",
    cell: (job) => {
      const answer = parseJobFieldValues(job.customFields).find((item) => item.id === field.id);
      return answer ? stripRichTextToPlain(formatJobFieldValue(field, answer.value)) : null;
    },
  }));
}

const STORAGE_KEY = "livefolio:jobs-columns";
const DEFAULT_COLUMNS = COLUMNS.filter((column) => !column.hidden)
  .map((column) => column.id)
  .join(",");

/** Which columns show, remembered in this browser. */
function useVisibleColumns() {
  const stored = useSyncExternalStore(
    (onChange) => {
      window.addEventListener(STORAGE_KEY, onChange);
      return () => window.removeEventListener(STORAGE_KEY, onChange);
    },
    () => {
      try {
        return localStorage.getItem(STORAGE_KEY) ?? DEFAULT_COLUMNS;
      } catch {
        return DEFAULT_COLUMNS;
      }
    },
    () => DEFAULT_COLUMNS,
  );
  const visible = new Set(stored.split(","));
  function toggle(id: string, on: boolean) {
    if (on) visible.add(id);
    else visible.delete(id);
    try {
      localStorage.setItem(STORAGE_KEY, [...visible].join(","));
    } catch {
      // Storage is blocked, so the choice cannot be kept.
    }
    window.dispatchEvent(new Event(STORAGE_KEY));
  }
  return { visible, toggle };
}

export function JobColumnsMenu({ fields }: { fields: readonly JobFieldDef[] }) {
  const { visible, toggle } = useVisibleColumns();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="font-sans">
          <Columns3 aria-hidden />
          Columns
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-96 max-w-64 min-w-44 overflow-y-auto">
        {[...COLUMNS, ...fieldColumns(fields)].map((column) => (
          <DropdownMenuCheckboxItem
            key={column.id}
            checked={visible.has(column.id)}
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(on) => toggle(column.id, on)}
          >
            <span className="truncate">{column.label}</span>
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function JobsTable({
  orgSlug,
  filters,
  sort,
  dir,
  page,
  stages,
  fields,
  members,
  canManage,
  changing,
  empty,
  onSort,
  onPage,
  onChange,
  onChangeMany,
}: {
  orgSlug: string;
  filters: JobFilters;
  sort: JobSort;
  dir: "asc" | "desc";
  page: number;
  stages: readonly JobStage[];
  fields: readonly JobFieldDef[];
  members: readonly OrgMember[] | undefined;
  canManage: boolean;
  changing: boolean;
  empty: ReactNode;
  onSort: (sort: JobSort, dir: "asc" | "desc") => void;
  onPage: (page: number) => void;
  onChange: (job: JobCard, changes: JobChanges) => Promise<boolean>;
  onChangeMany: (
    jobs: JobCard[],
    changes: Omit<JobChanges, "afterId">,
  ) => Promise<boolean>;
}) {
  const { visible } = useVisibleColumns();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const { data, isLoading, error, refetch } = useJobSearch(orgSlug, {
    filters,
    sort,
    dir,
    page,
    pageSize: PAGE_SIZE,
  });

  if (isLoading) return <ListSkeleton rows={8} />;
  if (error && !data) {
    return (
      <QueryError
        error={error}
        fallback="Couldn't load jobs."
        onRetry={() => void refetch()}
      />
    );
  }
  if (!data || data.total === 0) return empty;

  const columns = [...COLUMNS, ...fieldColumns(fields)].filter((column) => visible.has(column.id));
  const stageNames = new Map(data.stages.map((stage) => [stage.id, stage.name]));
  const stageName = (job: JobCard) =>
    (job.stageId && stageNames.get(job.stageId)) || JOB_STATUS_LABELS[job.status];
  // Only rows on screen count, so nothing out of sight is ever changed.
  const selected = data.jobs.filter((job) => picked.has(job.id));
  const allSelected = selected.length === data.jobs.length;
  const first = (data.page - 1) * data.pageSize + 1;

  function toggle(id: string, on: boolean) {
    const next = new Set(picked);
    if (on) next.add(id);
    else next.delete(id);
    setPicked(next);
  }

  function sortBy(column: JobSort) {
    if (sort === column) onSort(column, dir === "asc" ? "desc" : "asc");
    else {
      const ascending = column === "title" || column === "stage" || column === "deadline";
      onSort(column, ascending ? "asc" : "desc");
    }
  }

  function header(label: string, column?: JobSort) {
    if (!column) return label;
    const Arrow = dir === "asc" ? ArrowUp : ArrowDown;
    return (
      <Button
        variant="ghost"
        size="xs"
        onClick={() => sortBy(column)}
        className="-ml-2 text-text-secondary"
      >
        {label}
        {sort === column ? <Arrow data-icon="inline-end" aria-hidden /> : null}
      </Button>
    );
  }

  const ariaSort = (column?: JobSort) =>
    column && sort === column ? (dir === "asc" ? "ascending" : "descending") : undefined;

  return (
    <div className="flex flex-col gap-3">
      <div className="border-b border-border-default">
        {selected.length > 0 ? (
          <div
            className="flex flex-wrap items-center gap-1 rounded-[var(--radius-md)] bg-surface-sunken px-3 py-1.5"
            role="group"
            aria-label="Change selected jobs"
          >
            <span className="mr-2 text-sm text-text-primary" aria-live="polite">
              {selected.length} selected
            </span>
            {JOB_CHANGE_KINDS.map((kind) => (
              <DropdownMenu key={kind}>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="xs" className="font-sans" disabled={changing}>
                    {JOB_CHANGE_LABELS[kind]}
                    <ChevronDown aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="start"
                  className="max-h-80 max-w-64 min-w-44 overflow-y-auto"
                >
                  <JobChangeItems
                    kind={kind}
                    stages={stages}
                    people={assignablePeople(members)}
                    onChange={(changes) =>
                      void onChangeMany(selected, changes).then((done) => {
                        if (done) setPicked(new Set());
                      })
                    }
                  />
                </DropdownMenuContent>
              </DropdownMenu>
            ))}
            <Button
              variant="ghost"
              size="xs"
              className="ml-auto font-sans"
              onClick={() => setPicked(new Set())}
            >
              Clear selection
            </Button>
          </div>
        ) : null}
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {canManage ? (
                <TableHead className="w-9 pl-1">
                  <Checkbox
                    checked={allSelected ? true : selected.length > 0 ? "indeterminate" : false}
                    onCheckedChange={(on) =>
                      setPicked(new Set(on ? data.jobs.map((job) => job.id) : []))
                    }
                    aria-label="Select all jobs on this page"
                  />
                </TableHead>
              ) : null}
              <TableHead
                aria-sort={ariaSort("title")}
                className={cn("text-[13px] font-medium text-text-secondary", !canManage && "pl-1")}
              >
                {header("Job", "title")}
              </TableHead>
              {columns.map((column) => (
                <TableHead
                  key={column.id}
                  aria-sort={ariaSort(column.sort)}
                  className={cn("text-[13px] font-medium text-text-secondary", column.numeric && "text-right")}
                >
                  {header(column.label, column.sort)}
                </TableHead>
              ))}
              <TableHead className="w-10">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.jobs.map((job) => {
              const title = stripRichTextToPlain(job.title);
              const isPicked = picked.has(job.id);
              return (
                <TableRow key={job.id} data-state={isPicked ? "selected" : undefined}>
                  {canManage ? (
                    <TableCell className="pl-1">
                      <Checkbox
                        checked={isPicked}
                        onCheckedChange={(on) => toggle(job.id, on === true)}
                        aria-label={`Select ${title}`}
                      />
                    </TableCell>
                  ) : null}
                  <TableCell className={cn("max-w-72 min-w-52", !canManage && "pl-1")}>
                    <Link
                      href={jobPath(orgSlug, job.id)}
                      className="block truncate font-semibold text-text-primary underline-offset-4 hover:underline"
                    >
                      {title}
                    </Link>
                  </TableCell>
                  {columns.map((column) => (
                    <TableCell
                      key={column.id}
                      className={cn(
                        "max-w-48 truncate text-text-secondary",
                        column.numeric && "text-right tabular-nums",
                      )}
                    >
                      {column.cell(job, stageName)}
                    </TableCell>
                  ))}
                  <TableCell className="pr-2 text-right">
                    <JobMenu
                      orgSlug={orgSlug}
                      job={job}
                      stages={stages}
                      members={members}
                      canManage={canManage}
                      onChange={(changes) => void onChange(job, changes)}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <div className="flex items-center justify-between gap-3 text-xs text-text-secondary">
        <p>
          {first} to {first + data.jobs.length - 1} of {data.total.toLocaleString()}
        </p>
        {data.pageCount > 1 ? (
          <div className="flex gap-1">
            <Button
              variant="ghost"
              size="xs"
              className="font-sans"
              disabled={data.page <= 1}
              onClick={() => onPage(data.page - 1)}
            >
              Previous
            </Button>
            <Button
              variant="ghost"
              size="xs"
              className="font-sans"
              disabled={data.page >= data.pageCount}
              onClick={() => onPage(data.page + 1)}
            >
              Next
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
