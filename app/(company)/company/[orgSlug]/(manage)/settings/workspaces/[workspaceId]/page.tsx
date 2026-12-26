"use client";

import { useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  useUpdateWorkspace,
  useWorkspace,
} from "@/features/organization/api/use-organization";
import { SettingsHeader } from "@/features/organization/components/settings-shell";
import { WorkspaceTeamSection } from "@/features/organization/components/workspace-team-section";
import { ListSkeleton, QueryError } from "@/features/organization/components/workspace-ui";

type Workspace = NonNullable<ReturnType<typeof useWorkspace>["data"]>;

export default function WorkspaceSettingsPage() {
  const { orgSlug, workspaceId } = useParams<{ orgSlug: string; workspaceId: string }>();
  const { data: workspace, isLoading, error, refetch } = useWorkspace(orgSlug, workspaceId);

  if (isLoading) return <ListSkeleton rows={4} />;
  if (error || !workspace) {
    return (
      <QueryError
        error={error}
        fallback="Couldn't load this workspace."
        onRetry={() => void refetch()}
      />
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <SettingsHeader
        title={workspace.name}
        description={
          workspace.permissions.manageOrganization
            ? undefined
            : workspace.description || "Only owners and admins can change this workspace."
        }
      />
      {workspace.permissions.manageOrganization ? (
        <WorkspaceForm key={workspace.id} orgSlug={orgSlug} workspace={workspace} />
      ) : null}
      <WorkspaceTeamSection
        orgSlug={orgSlug}
        workspaceId={workspaceId}
        canManage={workspace.permissions.manageOrganization}
        viewerRole={workspace.role}
      />
    </div>
  );
}

function WorkspaceForm({ orgSlug, workspace }: { orgSlug: string; workspace: Workspace }) {
  const updateWorkspace = useUpdateWorkspace(orgSlug, workspace.id);
  const [name, setName] = useState(workspace.name);
  const [description, setDescription] = useState(workspace.description ?? "");
  const [fields, setFields] = useState<Array<{ id: string; label: string }>>(() =>
    Array.isArray(workspace.customJobFields) ? workspace.customJobFields : [],
  );

  async function save(event: FormEvent) {
    event.preventDefault();
    try {
      await updateWorkspace.mutateAsync({
        name: name.trim(),
        description: description.trim() || null,
        customJobFields: fields.filter((field) => field.label.trim()),
      });
      toast.success("Workspace saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save the workspace");
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-8">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="workspace-name">Name</FieldLabel>
          <Input
            id="workspace-name"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="workspace-description">Description</FieldLabel>
          <Textarea
            id="workspace-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={2}
          />
        </Field>
      </FieldGroup>

      <FieldGroup className="gap-3 border-t border-border-default pt-8">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-sm font-semibold text-text-primary">Extra job fields</h3>
          <p className="text-[13px] text-text-secondary">
            Shown when someone creates a job in this workspace, like “Travel required”.
          </p>
        </div>
        {fields.map((field, index) => (
          <div key={field.id} className="flex items-center gap-2">
            <Input
              aria-label={`Field ${index + 1}`}
              value={field.label}
              onChange={(event) =>
                setFields((all) =>
                  all.map((item) =>
                    item.id === field.id ? { ...item, label: event.target.value } : item,
                  ),
                )
              }
              placeholder="Field name"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-9"
              aria-label={`Remove ${field.label || "this field"}`}
              onClick={() => setFields((all) => all.filter((item) => item.id !== field.id))}
            >
              <X aria-hidden />
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => setFields((all) => [...all, { id: crypto.randomUUID(), label: "" }])}
        >
          <Plus data-icon="inline-start" aria-hidden />
          Add field
        </Button>
      </FieldGroup>

      <Button type="submit" className="self-start" disabled={updateWorkspace.isPending}>
        {updateWorkspace.isPending ? "Saving…" : "Save changes"}
      </Button>
    </form>
  );
}
