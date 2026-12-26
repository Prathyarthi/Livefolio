"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { OrganizationWorkspace } from "@/features/organization/api/use-organization";
import { CreateWorkspaceDialog } from "@/features/organization/components/create-workspace-dialog";
import { workspaceSettingsPath } from "@/features/organization/lib/paths";

export function WorkspacesSection({
  orgSlug,
  workspaces,
  canManage,
}: {
  orgSlug: string;
  workspaces: OrganizationWorkspace[];
  canManage: boolean;
}) {
  const [creating, setCreating] = useState(false);

  return (
    <section
      id="workspaces"
      className="scroll-mt-24 rounded-[var(--radius-lg)] border border-border-default bg-surface-raised"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 p-4 md:px-8 md:py-6">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold tracking-tight text-text-primary">
            Workspaces
          </h2>
          <p className="text-body-sm text-text-secondary">
            Each one has its own jobs, members and job fields.
          </p>
        </div>
        {canManage ? (
          <Button variant="outline" size="sm" onClick={() => setCreating(true)}>
            <Plus aria-hidden />
            New workspace
          </Button>
        ) : null}
      </div>
      {workspaces.length === 0 ? (
        <p className="border-t border-border-default p-4 text-body-sm text-text-secondary md:px-8">
          {canManage
            ? "Create a workspace to start adding jobs."
            : "You haven't been added to a workspace yet. Ask an owner or admin."}
        </p>
      ) : (
        <ul className="divide-y divide-border-default border-t border-border-default">
          {workspaces.map((workspace) => (
            <li key={workspace.id}>
              <Link
                href={workspaceSettingsPath(orgSlug, workspace.id)}
                className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-sunken md:px-8"
              >
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-text-primary">
                  {workspace.name}
                </span>
                <span className="text-xs text-text-muted">
                  {workspace.totalJobs} {workspace.totalJobs === 1 ? "job" : "jobs"}
                </span>
                <ChevronRight className="size-4 text-text-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <CreateWorkspaceDialog
        orgSlug={orgSlug}
        open={creating}
        onOpenChange={setCreating}
      />
    </section>
  );
}
