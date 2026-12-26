"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useOrganization } from "@/features/organization/api/use-organization";
import { CreateWorkspaceDialog } from "@/features/organization/components/create-workspace-dialog";
import { SettingsHeader } from "@/features/organization/components/settings-shell";
import { workspaceSettingsPath } from "@/features/organization/lib/paths";

function jobSummary(total: number, open: number) {
  if (total === 0) return "No jobs";
  return `${total} ${total === 1 ? "job" : "jobs"}, ${open} open`;
}

export function WorkspacesSection({ orgSlug }: { orgSlug: string }) {
  const { data: org } = useOrganization(orgSlug);
  const [creating, setCreating] = useState(false);
  if (!org) return null;
  const canManage = org.permissions.manageOrganization;

  return (
    <section className="flex flex-col gap-4">
      <SettingsHeader
        title="Workspaces"
        description="Each one has its own jobs, members and job fields."
        action={
          canManage ? (
            <Button variant="outline" size="sm" onClick={() => setCreating(true)}>
              <Plus data-icon="inline-start" aria-hidden />
              New workspace
            </Button>
          ) : null
        }
      />
      {org.workspaces.length === 0 ? (
        <p className="border-t border-border-default pt-4 text-sm text-text-secondary">
          {canManage
            ? "Create a workspace to start adding jobs."
            : "You haven't been added to a workspace yet. Ask an owner or admin."}
        </p>
      ) : (
        <ul className="divide-y divide-border-default border-y border-border-default">
          {org.workspaces.map((workspace) => (
            <li key={workspace.id}>
              <Link
                href={workspaceSettingsPath(orgSlug, workspace.id)}
                className="-mx-2 flex items-center gap-4 rounded-[var(--radius-md)] px-2 py-3 transition-colors hover:bg-surface-sunken"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-text-primary">
                    {workspace.name}
                  </span>
                  {workspace.description ? (
                    <span className="block truncate text-[13px] text-text-secondary">
                      {workspace.description}
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 text-[13px] text-text-secondary">
                  {jobSummary(workspace.totalJobs, workspace.publishedJobs)}
                </span>
                <span className="hidden w-24 shrink-0 text-right text-[13px] text-text-secondary sm:block">
                  {workspace.applicants > 0
                    ? `${workspace.applicants} ${workspace.applicants === 1 ? "candidate" : "candidates"}`
                    : null}
                </span>
                <ChevronRight className="size-4 shrink-0 text-text-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <CreateWorkspaceDialog orgSlug={orgSlug} open={creating} onOpenChange={setCreating} />
    </section>
  );
}
