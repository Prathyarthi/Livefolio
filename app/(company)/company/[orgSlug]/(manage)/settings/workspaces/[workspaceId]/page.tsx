"use client";

import { useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  JOB_FIELD_TYPES,
  JOB_FIELD_TYPE_LABELS,
  activeJobFields,
  type JobFieldDef,
  type JobFieldType,
} from "@/features/jobs/lib/job-fields";
import {
  useUpdateWorkspace,
  useWorkspace,
} from "@/features/organization/api/use-organization";
import { SettingsHeader } from "@/features/organization/components/settings-shell";
import { WorkspaceTeamSection } from "@/features/organization/components/workspace-team-section";
import { ListSkeleton, QueryError } from "@/features/organization/components/workspace-ui";

type Workspace = NonNullable<ReturnType<typeof useWorkspace>["data"]>;
/** Options are typed as one line and split when saved. */
type FieldDraft = Omit<JobFieldDef, "options"> & { options: string };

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
  const [fields, setFields] = useState<FieldDraft[]>(() =>
    activeJobFields(workspace.customJobFields).map((field) => ({
      ...field,
      options: field.options.join(", "),
    })),
  );

  async function save(event: FormEvent) {
    event.preventDefault();
    try {
      await updateWorkspace.mutateAsync({
        name: name.trim(),
        description: description.trim() || null,
        customJobFields: fields
          .filter((field) => field.label.trim())
          .map((field) => ({ ...field, options: field.options.split(",") })),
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
            Everyone who creates a job in this workspace fills these in.
          </p>
        </div>
        {fields.map((field, index) => (
          <JobFieldRow
            key={field.id}
            field={field}
            index={index}
            onChange={(change) =>
              setFields((all) =>
                all.map((item) => (item.id === field.id ? { ...item, ...change } : item)),
              )
            }
            onRemove={() => setFields((all) => all.filter((item) => item.id !== field.id))}
          />
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() =>
            setFields((all) => [
              ...all,
              {
                id: crypto.randomUUID(),
                label: "",
                type: "text",
                options: "",
                required: false,
                internal: false,
              },
            ])
          }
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

function JobFieldRow({
  field,
  index,
  onChange,
  onRemove,
}: {
  field: FieldDraft;
  index: number;
  onChange: (change: Partial<FieldDraft>) => void;
  onRemove: () => void;
}) {
  const label = field.label.trim() || `field ${index + 1}`;
  return (
    <div className="flex flex-col gap-2.5 border-b border-border-default pb-4">
      <div className="flex items-center gap-2">
        <Input
          aria-label={`Field ${index + 1}`}
          value={field.label}
          maxLength={120}
          onChange={(event) => onChange({ label: event.target.value })}
          placeholder="Field name"
        />
        <Select
          value={field.type}
          onValueChange={(type) => onChange({ type: type as JobFieldType })}
        >
          <SelectTrigger aria-label={`Type of ${label}`} className="w-36 shrink-0 sm:w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {JOB_FIELD_TYPES.map((type) => (
              <SelectItem key={type} value={type}>
                {JOB_FIELD_TYPE_LABELS[type]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-9"
          aria-label={`Remove ${label}`}
          onClick={onRemove}
        >
          <X aria-hidden />
        </Button>
      </div>
      {field.type === "choice" ? (
        <Input
          aria-label={`Options for ${label}`}
          value={field.options}
          onChange={(event) => onChange({ options: event.target.value })}
          placeholder="Options, separated by commas"
        />
      ) : null}
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-text-secondary">
        <label className="flex items-center gap-2">
          <Checkbox
            checked={field.required}
            onCheckedChange={(on) => onChange({ required: on === true })}
          />
          Required to publish
        </label>
        <label className="flex items-center gap-2">
          <Checkbox
            checked={field.internal}
            onCheckedChange={(on) => onChange({ internal: on === true })}
          />
          Team only
        </label>
      </div>
    </div>
  );
}
