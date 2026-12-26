"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Kanban, List, Plus } from "lucide-react";
import { BrandButton, Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useJobOptions } from "@/features/jobs/api/use-job-board";
import {
  JobFilterChips,
  JobFilterMenu,
  JobSearchInput,
} from "@/features/jobs/components/job-filter-bar";
import { assignablePeople } from "@/features/jobs/components/job-menu";
import { JobsBoard } from "@/features/jobs/components/jobs-board";
import { JobColumnsMenu, JobsTable } from "@/features/jobs/components/jobs-table";
import { SavedViewsMenu } from "@/features/jobs/components/saved-views-menu";
import { useJobActions } from "@/features/jobs/components/use-job-actions";
import { useJobView, type JobView } from "@/features/jobs/components/use-job-view";
import { activeJobFields } from "@/features/jobs/lib/job-fields";
import { activeFilterCount } from "@/features/jobs/lib/job-filters";
import { useOrgMembers, useOrganization } from "@/features/organization/api/use-organization";
import { PageSkeleton, QueryError } from "@/features/organization/components/workspace-ui";
import { newJobPath, orgDashboardPath } from "@/features/organization/lib/paths";
import { cn } from "@/lib/utils";

export function JobsPage({ orgSlug }: { orgSlug: string }) {
  const { filters: requested, view, sort, dir, page, viewQuery, ...set } = useJobView();
  const org = useOrganization(orgSlug);
  const options = useJobOptions(orgSlug);
  const { data: members } = useOrgMembers(orgSlug);
  const stages = options.data?.stages ?? [];
  const actions = useJobActions(orgSlug, stages);

  if (org.isLoading) return <PageSkeleton />;
  if (!org.data) {
    return (
      <div className="p-4 md:p-8">
        <QueryError error={org.error} onRetry={() => void org.refetch()} />
      </div>
    );
  }

  const { workspaces, permissions } = org.data;
  const canManage = permissions.manageJobs;
  // A link can carry a workspace this person cannot open.
  const workspace = workspaces.find((item) => item.id === requested.workspace) ?? null;
  // Each workspace has its own fields, so they show once it's clear which one.
  const fields = activeJobFields(
    (workspace ?? (workspaces.length === 1 ? workspaces[0] : null))?.customJobFields,
  );
  const filters = {
    ...requested,
    workspace: workspace?.id ?? null,
    field: fields.some((field) => field.id === requested.field?.id) ? requested.field : null,
  };
  const people = assignablePeople(members, workspace?.id);
  const narrowed = activeFilterCount(filters) > 0 || filters.q !== "";
  const hasJobs = workspaces.some(
    (item) => (!workspace || item.id === workspace.id) && item.totalJobs > 0,
  );
  const board = view === "board";

  let content: ReactNode;
  if (workspaces.length === 0) {
    content = (
      <Notice
        title="You're not in a workspace yet"
        text="Every job belongs to a workspace. Create one, or ask an owner or admin to add you to theirs."
      >
        <Button variant="outline" size="sm" asChild>
          <Link href={orgDashboardPath(orgSlug)}>Go to overview</Link>
        </Button>
      </Notice>
    );
  } else if (!hasJobs) {
    content = (
      <Notice
        title={workspace ? `No jobs in ${workspace.name}` : "No jobs yet"}
        text={
          canManage
            ? "New jobs start as drafts that only your team can see."
            : "Jobs show up here once a recruiter adds them."
        }
      >
        {canManage ? (
          <BrandButton asChild>
            <Link href={newJobPath(orgSlug, workspace?.id)}>Create a job</Link>
          </BrandButton>
        ) : null}
      </Notice>
    );
  } else if (board) {
    content = (
      <JobsBoard
        orgSlug={orgSlug}
        filters={filters}
        stages={stages}
        members={members}
        canManage={canManage}
        showWorkspace={!workspace && workspaces.length > 1}
        onChange={actions.change}
      />
    );
  } else {
    content = (
      <JobsTable
        orgSlug={orgSlug}
        filters={filters}
        sort={sort}
        dir={dir}
        page={page}
        stages={stages}
        fields={fields}
        members={members}
        canManage={canManage}
        changing={actions.isPending}
        onSort={set.setSort}
        onPage={set.setPage}
        onChange={actions.change}
        onChangeMany={actions.changeMany}
        empty={
          <Notice
            title="No jobs match"
            text={narrowed ? "Try removing a filter or changing the search." : "Nothing to show."}
          />
        }
      />
    );
  }

  return (
    <div
      className={cn(
        "flex w-full flex-col gap-4 p-4 md:px-8 md:py-6",
        // The board fills the window, and each column scrolls on its own.
        board && hasJobs && "h-[calc(100svh-4rem)] min-h-[30rem] md:h-svh",
      )}
    >
      <header className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-text-primary">Jobs</h1>
          <p className="truncate text-sm text-text-secondary">
            {workspace?.name ?? "All workspaces"}
          </p>
        </div>
        {canManage && workspaces.length > 0 ? (
          <BrandButton asChild>
            <Link href={newJobPath(orgSlug, workspace?.id)}>
              <Plus aria-hidden />
              New job
            </Link>
          </BrandButton>
        ) : null}
      </header>

      {hasJobs ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <JobSearchInput value={filters.q} onChange={(q) => set.setFilters({ q })} />
            <JobFilterMenu
              filters={filters}
              stages={stages}
              departments={options.data?.departments ?? []}
              fields={fields}
              people={people}
              onChange={set.setFilters}
            />
            <SavedViewsMenu orgSlug={orgSlug} current={viewQuery} onOpen={set.openView} />
            <div className="ml-auto flex items-center gap-1">
              {board ? null : <JobColumnsMenu fields={fields} />}
              <ToggleGroup
                type="single"
                size="sm"
                variant="outline"
                value={view}
                onValueChange={(next) => {
                  if (next) set.setView(next as JobView);
                }}
                aria-label="View"
              >
                <ToggleGroupItem value="board" aria-label="Board">
                  <Kanban aria-hidden />
                  <span className="hidden sm:inline">Board</span>
                </ToggleGroupItem>
                <ToggleGroupItem value="list" aria-label="List">
                  <List aria-hidden />
                  <span className="hidden sm:inline">List</span>
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
          </div>
          <JobFilterChips
            filters={filters}
            stages={stages}
            fields={fields}
            people={people}
            onChange={set.setFilters}
          />
        </div>
      ) : null}

      {content}
      {actions.dialog}
    </div>
  );
}

function Notice({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <Empty className="border border-border-default">
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{text}</EmptyDescription>
      </EmptyHeader>
      {children ? <EmptyContent>{children}</EmptyContent> : null}
    </Empty>
  );
}
