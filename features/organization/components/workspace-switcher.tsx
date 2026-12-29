"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronsUpDown, Layers, Plus, Settings2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenuButton } from "@/components/ui/sidebar";
import { CreateWorkspaceDialog } from "@/features/organization/components/create-workspace-dialog";
import { workspaceSettingsPath } from "@/features/organization/lib/paths";

const ALL = "__all";

export function WorkspaceSwitcher({
  orgSlug,
  workspaces,
  workspaceId,
  onChange,
  canCreate,
}: {
  orgSlug: string;
  workspaces: Array<{ id: string; name: string }>;
  workspaceId: string | null;
  onChange: (workspaceId: string | null) => void;
  canCreate: boolean;
}) {
  const [creating, setCreating] = useState(false);
  const current = workspaces.find((workspace) => workspace.id === workspaceId);
  const label = current?.name ?? "All workspaces";

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <SidebarMenuButton
            aria-label={`Workspace: ${label}`}
            tooltip={label}
            className="border border-border-default"
          >
            <Layers aria-hidden />
            <span className="min-w-0 flex-1 truncate">{label}</span>
            <ChevronsUpDown
              className="text-text-muted group-data-[collapsible=icon]:hidden"
              aria-hidden
            />
          </SidebarMenuButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-60">
          <DropdownMenuLabel>Show jobs from</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={current?.id ?? ALL}
            onValueChange={(value) => onChange(value === ALL ? null : value)}
          >
            <DropdownMenuRadioItem value={ALL}>All workspaces</DropdownMenuRadioItem>
            {workspaces.map((workspace) => (
              <DropdownMenuRadioItem key={workspace.id} value={workspace.id}>
                <span className="truncate">{workspace.name}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          {current || canCreate ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                {current ? (
                  <DropdownMenuItem asChild>
                    <Link href={workspaceSettingsPath(orgSlug, current.id)}>
                      <Settings2 aria-hidden />
                      Workspace settings
                    </Link>
                  </DropdownMenuItem>
                ) : null}
                {canCreate ? (
                  <DropdownMenuItem onSelect={() => setCreating(true)}>
                    <Plus aria-hidden />
                    New workspace
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuGroup>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <CreateWorkspaceDialog
        orgSlug={orgSlug}
        open={creating}
        onOpenChange={setCreating}
        onCreated={onChange}
      />
    </>
  );
}
