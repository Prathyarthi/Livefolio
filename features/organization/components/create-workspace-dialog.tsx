"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BrandButton, Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";
import { useCreateWorkspace } from "@/features/organization/api/use-organization";
import { orgPath } from "@/features/organization/lib/paths";
import { ApiRequestError } from "@/lib/api-request";

export function CreateWorkspaceDialog({
  orgSlug,
  open,
  onOpenChange,
  onCreated,
}: {
  orgSlug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (workspaceId: string) => void;
}) {
  const router = useRouter();
  const createWorkspace = useCreateWorkspace(orgSlug);
  const [name, setName] = useState("");

  function changeOpen(next: boolean) {
    if (createWorkspace.isPending) return;
    if (!next) setName("");
    onOpenChange(next);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    try {
      const workspace = await createWorkspace.mutateAsync({ name: name.trim() });
      toast.success("Workspace created");
      setName("");
      onOpenChange(false);
      onCreated?.(workspace.id);
    } catch (error) {
      const upgrade = error instanceof ApiRequestError && error.upgradeRequired;
      toast.error(
        error instanceof Error ? error.message : "Failed to create workspace",
        upgrade
          ? {
              action: {
                label: "Upgrade",
                onClick: () =>
                  router.push(orgPath(error.upgradeOrgSlug ?? orgSlug, "billing")),
              },
            }
          : undefined,
      );
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle>New workspace</DialogTitle>
            <DialogDescription>
              A workspace keeps a team&apos;s jobs together. Recruiters and hiring
              managers only see the workspaces they are added to.
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="new-workspace-name">Name</FieldLabel>
            <Input
              id="new-workspace-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Engineering"
              maxLength={80}
              autoFocus
            />
          </Field>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => changeOpen(false)}
            >
              Cancel
            </Button>
            <BrandButton
              type="submit"
              disabled={!name.trim() || createWorkspace.isPending}
            >
              {createWorkspace.isPending ? "Creating…" : "Create workspace"}
            </BrandButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
