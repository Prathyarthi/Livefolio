"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { BrandButton, Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useAgent, useAgentAction } from "@/features/agents/api/use-agents";
import {
  AGENT_SOURCES,
  AGENT_TEMPLATES,
  MAX_INSTRUCTIONS,
  SOURCE_LABELS,
  SUGGESTION_LABELS,
  SUGGESTION_TYPES,
  TARGET_LABELS,
  describeConfig,
  parseConfig,
  type AgentConfig,
  type AgentTarget,
} from "@/features/agents/lib/agent";
import {
  useOrganization,
  type OrganizationDetail,
} from "@/features/organization/api/use-organization";
import { PageSkeleton, QueryError } from "@/features/organization/components/workspace-ui";
import { agentsPath } from "@/features/organization/lib/paths";
import { Choice, toOptions } from "@/features/workflows/components/step-fields";

type Draft = {
  name: string;
  description: string;
  enabled: boolean;
  workspaceId: string | null;
  config: AgentConfig;
};

const ALL = "all";
const BLANK: AgentConfig = { target: "job", instructions: "", reads: ["jobs"], suggests: [] };

/**
 * Sets up an agent. `id` is null for a new one, which can start from a
 * template (?template=) or from another agent (?copy=).
 */
export function AgentEditor({ orgSlug, id }: { orgSlug: string; id: string | null }) {
  const params = useSearchParams();
  const copyId = id === null ? params.get("copy") : null;
  const org = useOrganization(orgSlug);
  const source = useAgent(orgSlug, id ?? copyId);

  if (org.isLoading || source.isLoading) return <PageSkeleton />;
  if (!org.data || ((id ?? copyId) && !source.data)) {
    return (
      <div className="p-4 md:p-8">
        <QueryError
          error={org.error ?? source.error}
          fallback="Couldn't load this agent."
          onRetry={() => {
            void org.refetch();
            if (id ?? copyId) void source.refetch();
          }}
        />
      </div>
    );
  }

  const template = AGENT_TEMPLATES.find((item) => item.id === params.get("template"));
  const initial: Draft = source.data
    ? {
        name: id ? source.data.name : `${source.data.name} copy`.slice(0, 80),
        description: source.data.description ?? "",
        enabled: id ? source.data.enabled : true,
        workspaceId: source.data.workspaceId,
        config: parseConfig(source.data.config) ?? BLANK,
      }
    : {
        name: template?.name ?? "",
        description: template?.description ?? "",
        enabled: true,
        workspaceId: org.data.permissions.manageOrganization
          ? null
          : (org.data.workspaces[0]?.id ?? null),
        config: template?.config ?? BLANK,
      };
  return <EditorForm key={id ?? "new"} orgSlug={orgSlug} id={id} initial={initial} org={org.data} />;
}

function EditorForm({
  orgSlug,
  id,
  initial,
  org,
}: {
  orgSlug: string;
  id: string | null;
  initial: Draft;
  org: OrganizationDetail;
}) {
  const router = useRouter();
  const action = useAgentAction(orgSlug);
  const [draft, setDraft] = useState(initial);
  const { config } = draft;
  const patch = (change: Partial<Draft>) => setDraft((all) => ({ ...all, ...change }));
  const patchConfig = (change: Partial<AgentConfig>) =>
    setDraft((all) => ({ ...all, config: { ...all.config, ...change } }));

  // Editing a job only makes sense for an agent that looks at one.
  const suggestionTypes = SUGGESTION_TYPES.filter(
    (type) => type !== "job_text" || config.target === "job",
  );

  async function submit() {
    try {
      const result = await action.mutateAsync({ type: "save", id, input: draft });
      toast.success("Agent saved");
      const saved = id ?? result.id;
      router.push(agentsPath(orgSlug, saved));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save the agent");
    }
  }

  async function remove() {
    if (id === null) return;
    try {
      await action.mutateAsync({ type: "delete", id });
      router.replace(agentsPath(orgSlug));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't delete the agent");
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      className="mx-auto flex w-full max-w-[1200px] flex-col gap-8 p-4 pb-12 md:p-8"
    >
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="min-w-0 truncate text-xl font-semibold tracking-tight text-text-primary">
          {id === null ? "New agent" : initial.name}
        </h1>
        <BrandButton type="submit" disabled={action.isPending}>
          {action.isPending ? "Saving…" : "Save agent"}
        </BrandButton>
      </header>

      <div className="grid items-start gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="agent-name">Name</FieldLabel>
            <Input
              id="agent-name"
              value={draft.name}
              required
              maxLength={80}
              placeholder="Screening helper"
              onChange={(event) => patch({ name: event.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="agent-description">Description</FieldLabel>
            <Input
              id="agent-description"
              value={draft.description}
              maxLength={200}
              placeholder="What your team can use it for"
              onChange={(event) => patch({ description: event.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="agent-instructions">What should it do?</FieldLabel>
            <Textarea
              id="agent-instructions"
              value={config.instructions}
              required
              rows={8}
              maxLength={MAX_INSTRUCTIONS}
              placeholder="Compare the candidates with the job's requirements. For each of the top five, say what matches, what is missing and what to ask in the interview."
              onChange={(event) => patchConfig({ instructions: event.target.value })}
            />
            <FieldDescription>
              Write it as you would explain it to a new colleague.
            </FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="agent-target">Looks at</FieldLabel>
            <Choice
              id="agent-target"
              value={config.target}
              options={toOptions(TARGET_LABELS)}
              onChange={(target) =>
                patchConfig({
                  target: target as AgentTarget,
                  suggests:
                    target === "job"
                      ? config.suggests
                      : config.suggests.filter((type) => type !== "job_text"),
                })
              }
            />
          </Field>
          <Checks
            legend="Can read"
            options={AGENT_SOURCES.map((value) => ({ value, ...SOURCE_LABELS[value] }))}
            chosen={config.reads}
            onChange={(reads) => patchConfig({ reads })}
          />
          <Checks
            legend="Can suggest"
            options={suggestionTypes.map((value) => ({ value, ...SUGGESTION_LABELS[value] }))}
            chosen={config.suggests}
            onChange={(suggests) => patchConfig({ suggests })}
          />
        </FieldGroup>

        <aside className="flex min-w-0 flex-col gap-8">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="agent-workspace">Available in</FieldLabel>
              <Choice
                id="agent-workspace"
                className="w-full"
                value={draft.workspaceId ?? ALL}
                options={[
                  ...(org.permissions.manageOrganization
                    ? [{ value: ALL, label: "All workspaces" }]
                    : []),
                  ...org.workspaces.map((item) => ({ value: item.id, label: item.name })),
                ]}
                onChange={(next) => patch({ workspaceId: next === ALL ? null : next })}
              />
            </Field>
            <Field orientation="horizontal">
              <div className="flex flex-1 flex-col gap-1">
                <FieldLabel htmlFor="agent-enabled">Turned on</FieldLabel>
                <FieldDescription>People and workflows can run it.</FieldDescription>
              </div>
              <Switch
                id="agent-enabled"
                checked={draft.enabled}
                onCheckedChange={(enabled) => patch({ enabled })}
              />
            </Field>
          </FieldGroup>

          <section className="flex flex-col gap-3 text-sm text-text-secondary">
            <h2 className="border-b border-border-default pb-2 font-semibold text-text-primary">
              Summary
            </h2>
            <ul className="flex flex-col gap-1.5" aria-live="polite">
              {describeConfig(config).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>

          {id !== null ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" variant="outline" size="sm" className="self-start">
                  Delete agent
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete {initial.name}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Its runs and suggestions are deleted too. Turn it off instead to keep the
                    history.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep it</AlertDialogCancel>
                  <AlertDialogAction onClick={() => void remove()}>Delete agent</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : null}
        </aside>
      </div>
    </form>
  );
}

function Checks<T extends string>({
  legend,
  options,
  chosen,
  onChange,
}: {
  legend: string;
  options: Array<{ value: T; label: string; hint: string }>;
  chosen: T[];
  onChange: (chosen: T[]) => void;
}) {
  return (
    <FieldSet className="gap-3">
      <FieldLegend variant="label">{legend}</FieldLegend>
      {options.map(({ value, label, hint }) => (
        <Field key={value} orientation="horizontal">
          <Checkbox
            id={`agent-${value}`}
            checked={chosen.includes(value)}
            onCheckedChange={(checked) =>
              onChange(
                checked === true ? [...chosen, value] : chosen.filter((item) => item !== value),
              )
            }
          />
          <FieldContent>
            <FieldLabel htmlFor={`agent-${value}`}>{label}</FieldLabel>
            <FieldDescription>{hint}</FieldDescription>
          </FieldContent>
        </Field>
      ))}
    </FieldSet>
  );
}
