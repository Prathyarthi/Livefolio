"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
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
        <ItemGroup className="divide-y divide-border-default border-y border-border-default">
          {org.workspaces.map((workspace) => (
            <div key={workspace.id} role="listitem">
              <Item asChild size="sm" className="-mx-2 flex-nowrap gap-4 border-0 px-2">
                <Link href={workspaceSettingsPath(orgSlug, workspace.id)}>
                  <ItemContent className="min-w-0 gap-0">
                    <ItemTitle className="max-w-full truncate">{workspace.name}</ItemTitle>
                    {workspace.description ? (
                      <ItemDescription className="line-clamp-1">
                        {workspace.description}
                      </ItemDescription>
                    ) : null}
                  </ItemContent>
                  <ItemActions className="shrink-0 gap-4 text-[13px] text-text-secondary">
                    <span>{jobSummary(workspace.totalJobs, workspace.publishedJobs)}</span>
                    <span className="hidden w-24 text-right sm:block">
                      {workspace.applicants > 0
                        ? `${workspace.applicants} ${workspace.applicants === 1 ? "candidate" : "candidates"}`
                        : null}
                    </span>
                    <ChevronRight className="size-4 text-text-muted" aria-hidden />
                  </ItemActions>
                </Link>
              </Item>
            </div>
          ))}
        </ItemGroup>
      )}
      <CreateWorkspaceDialog orgSlug={orgSlug} open={creating} onOpenChange={setCreating} />
    </section>
  );
}
