"use client";

import { useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useAgents, type AgentSummary } from "@/features/agents/api/use-agents";
import {
  useIntegrations,
  type Integration,
} from "@/features/integrations/api/use-integrations";
import { useJobOptions, type JobStage } from "@/features/jobs/api/use-job-board";
import { assignablePeople } from "@/features/jobs/components/job-menu";
import { activeJobFields } from "@/features/jobs/lib/job-fields";
import {
  useOrgMembers,
  useOrganization,
  type OrgMember,
  type OrganizationDetail,
} from "@/features/organization/api/use-organization";
import { PageSkeleton, QueryError } from "@/features/organization/components/workspace-ui";
import { settingsPath, workflowPath } from "@/features/organization/lib/paths";
import {
  useWorkflow,
  useWorkflowAction,
  type WorkflowInput,
  type WorkflowRun,
} from "@/features/workflows/api/use-workflows";
import { RunList } from "@/features/workflows/components/run-list";
import {
  Choice,
  ConditionFields,
  NEW_CONDITION,
  StepFields,
  newStep,
  toOptions,
  type ConditionContext,
} from "@/features/workflows/components/step-fields";
import {
  MAX_CONDITIONS,
  MAX_STEPS,
  parseDefinition,
  type Condition,
  type WorkflowDefinition,
  type WorkflowStep,
  type WorkflowTrigger,
} from "@/features/workflows/lib/definition";
import {
  STEP_LABELS,
  TRIGGER_LABELS,
  workflowTemplates,
} from "@/features/workflows/lib/describe";

type Keyed<T> = T & { key: string };
type Draft = {
  name: string;
  enabled: boolean;
  workspaceId: string | null;
  trigger: WorkflowTrigger;
  conditions: Array<Keyed<Condition>>;
  steps: Array<Keyed<WorkflowStep>>;
};

const ALL = "all";

const keyed = <T,>(item: T): Keyed<T> => ({ ...item, key: crypto.randomUUID() });

function toDraft(
  input: Pick<Draft, "name" | "enabled" | "workspaceId">,
  definition: WorkflowDefinition | null,
): Draft {
  return {
    name: input.name,
    enabled: input.enabled,
    workspaceId: input.workspaceId,
    trigger: definition?.trigger ?? { type: "stage", stageId: "" },
    conditions: (definition?.conditions ?? []).map(keyed),
    steps: (definition?.steps ?? []).map(keyed),
  };
}

function toInput({ name, enabled, workspaceId, trigger, conditions, steps }: Draft): WorkflowInput {
  // The server drops the keys, which only exist to keep rows apart here.
  return { name, enabled, workspaceId, definition: { trigger, conditions, steps } };
}

/** Loads everything the form chooses from, then shows it. `id` is null for a new one. */
export function WorkflowEditor({ orgSlug, id }: { orgSlug: string; id: string | null }) {
  const template = useSearchParams().get("template");
  const org = useOrganization(orgSlug);
  const options = useJobOptions(orgSlug);
  const members = useOrgMembers(orgSlug);
  const integrations = useIntegrations(orgSlug);
  const agents = useAgents(orgSlug);
  const saved = useWorkflow(orgSlug, id);
  const queries = [org, options, members, integrations, agents, saved];

  if (queries.some((query) => query.isLoading)) {
    return <PageSkeleton />;
  }
  if (
    !org.data ||
    !options.data ||
    !members.data ||
    !integrations.data ||
    !agents.data ||
    (id && !saved.data)
  ) {
    const failed = queries.filter((query) => query.error);
    return (
      <div className="p-4 md:p-8">
        <QueryError
          error={failed[0]?.error}
          fallback="Couldn't load this workflow."
          onRetry={() => failed.forEach((query) => void query.refetch())}
        />
      </div>
    );
  }

  const start = workflowTemplates(options.data.stages).find((item) => item.id === template);
  const initial = saved.data
    ? toDraft(saved.data, parseDefinition(saved.data.definition))
    : toDraft(
        {
          name: start?.name ?? "",
          enabled: true,
          workspaceId: org.data.permissions.manageOrganization
            ? null
            : (org.data.workspaces[0]?.id ?? null),
        },
        start?.definition ?? null,
      );
  return (
    <EditorForm
      key={id ?? "new"}
      orgSlug={orgSlug}
      id={id}
      initial={initial}
      runs={saved.data?.runs ?? []}
      org={org.data}
      members={members.data}
      stages={options.data.stages}
      departments={options.data.departments}
      integrations={integrations.data.integrations}
      agents={agents.data.agents}
    />
  );
}

function EditorForm({
  orgSlug,
  id,
  initial,
  runs,
  org,
  members,
  stages,
  departments,
  integrations,
  agents,
}: {
  orgSlug: string;
  id: string | null;
  initial: Draft;
  runs: WorkflowRun[];
  org: OrganizationDetail;
  members: OrgMember[];
  stages: JobStage[];
  departments: string[];
  integrations: Integration[];
  agents: AgentSummary[];
}) {
  const router = useRouter();
  const action = useWorkflowAction(orgSlug);
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(saved);
  const changed = id === null || JSON.stringify(draft) !== JSON.stringify(saved);
  const patch = (change: Partial<Draft>) => setDraft((all) => ({ ...all, ...change }));

  const workspace = org.workspaces.find((item) => item.id === draft.workspaceId);
  const people = assignablePeople(members, draft.workspaceId ?? undefined).map((person) => ({
    value: person.id,
    label: person.name,
  }));
  const stageOptions = stages.map((stage) => ({ value: stage.id, label: stage.name }));
  const context: ConditionContext = {
    people,
    departments,
    fields: activeJobFields(workspace?.customJobFields),
  };

  async function submit() {
    try {
      const result = await action.mutateAsync({ type: "save", id, input: toInput(draft) });
      toast.success("Workflow saved");
      setSaved(draft);
      if (id === null && result.id) router.replace(workflowPath(orgSlug, result.id));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save the workflow");
    }
  }

  async function remove() {
    if (id === null) return;
    try {
      await action.mutateAsync({ type: "delete", id });
      router.replace(workflowPath(orgSlug));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't delete the workflow");
    }
  }

  const patchStep = (key: string, change: Partial<WorkflowStep>) =>
    patch({
      steps: draft.steps.map((step) =>
        step.key === key ? ({ ...step, ...change } as Keyed<WorkflowStep>) : step,
      ),
    });

  function moveStep(index: number, by: -1 | 1) {
    const steps = [...draft.steps];
    [steps[index], steps[index + by]] = [steps[index + by], steps[index]];
    patch({ steps });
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
          {saved.name || "New workflow"}
        </h1>
        <div className="flex items-center gap-2">
          {id !== null && changed ? (
            <Button type="button" variant="ghost" onClick={() => setDraft(saved)}>
              Discard changes
            </Button>
          ) : null}
          <BrandButton type="submit" disabled={!changed || action.isPending}>
            {action.isPending ? "Saving…" : "Save workflow"}
          </BrandButton>
        </div>
      </header>

      <div className="grid items-start gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-8">
          <Part title="When">
            <div className="flex flex-wrap items-center gap-2">
              <Choice
                label="What starts this workflow"
                value={draft.trigger.type}
                options={toOptions(TRIGGER_LABELS)}
                onChange={(type) =>
                  patch({
                    trigger: (type === "stage"
                      ? { type, stageId: "" }
                      : { type }) as WorkflowTrigger,
                  })
                }
              />
              {draft.trigger.type === "stage" ? (
                <Choice
                  label="Stage"
                  placeholder="Choose a stage"
                  value={draft.trigger.stageId}
                  options={stageOptions}
                  onChange={(stageId) => patch({ trigger: { type: "stage", stageId } })}
                />
              ) : null}
            </div>
          </Part>

          <Part
            title="Only if"
            hint={draft.conditions.length > 1 ? "All of these must be true." : null}
          >
            {draft.conditions.length === 0 ? (
              <p className="text-sm text-text-secondary">Runs for every job.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {draft.conditions.map((condition) => (
                  <li key={condition.key} className="flex items-start gap-2">
                    <ConditionFields
                      condition={condition}
                      context={context}
                      onChange={(next) =>
                        patch({
                          conditions: draft.conditions.map((item) =>
                            item.key === condition.key ? { ...next, key: item.key } : item,
                          ),
                        })
                      }
                    />
                    <IconButton
                      label="Remove condition"
                      onClick={() =>
                        patch({
                          conditions: draft.conditions.filter(
                            (item) => item.key !== condition.key,
                          ),
                        })
                      }
                    >
                      <X aria-hidden />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              disabled={draft.conditions.length >= MAX_CONDITIONS}
              onClick={() => patch({ conditions: [...draft.conditions, keyed(NEW_CONDITION)] })}
            >
              <Plus data-icon="inline-start" aria-hidden />
              Add condition
            </Button>
          </Part>

          <Part title="Then">
            {draft.steps.length === 0 ? (
              <p className="text-sm text-text-secondary">
                Add the first step. Steps run in order, from top to bottom.
              </p>
            ) : (
              <ol className="flex flex-col divide-y divide-border-default">
                {draft.steps.map((step, index) => {
                  const label = `step ${index + 1}`;
                  return (
                    <li key={step.key} className="flex gap-3 py-4 first:pt-0">
                      <span
                        className="w-5 shrink-0 pt-1.5 text-sm tabular-nums text-text-muted"
                        aria-hidden
                      >
                        {index + 1}
                      </span>
                      <div className="flex min-w-0 flex-1 flex-col gap-3">
                        <div className="flex min-h-8 items-center justify-between gap-2">
                          <h3 className="text-sm font-medium text-text-primary">
                            {STEP_LABELS[step.type]}
                          </h3>
                          <div className="flex shrink-0">
                            <IconButton
                              label={`Move ${label} up`}
                              disabled={index === 0}
                              onClick={() => moveStep(index, -1)}
                            >
                              <ArrowUp aria-hidden />
                            </IconButton>
                            <IconButton
                              label={`Move ${label} down`}
                              disabled={index === draft.steps.length - 1}
                              onClick={() => moveStep(index, 1)}
                            >
                              <ArrowDown aria-hidden />
                            </IconButton>
                            <IconButton
                              label={`Remove ${label}`}
                              onClick={() =>
                                patch({
                                  steps: draft.steps.filter((item) => item.key !== step.key),
                                })
                              }
                            >
                              <X aria-hidden />
                            </IconButton>
                          </div>
                        </div>
                        <StepFields
                          step={step}
                          people={people}
                          stages={stageOptions}
                          integrations={integrations.filter(
                            (item) => !item.workspace || item.workspace.id === draft.workspaceId,
                          )}
                          agents={agents
                            .filter(
                              (item) =>
                                item.target === "job" &&
                                (!item.workspace || item.workspace.id === draft.workspaceId),
                            )
                            .map((item) => ({ value: item.id, label: item.name }))}
                          settingsHref={
                            org.permissions.manageOrganization
                              ? settingsPath(orgSlug, "integrations")
                              : null
                          }
                          hasCandidate={draft.trigger.type === "application"}
                          onChange={(change) => patchStep(step.key, change)}
                        />
                        {step.when ? (
                          <div className="flex flex-col gap-1.5">
                            <span className="text-[13px] text-text-secondary">Only if</span>
                            <div className="flex items-start gap-2">
                              <ConditionFields
                                condition={step.when}
                                context={context}
                                onChange={(when) => patchStep(step.key, { when })}
                              />
                              <IconButton
                                label={`Remove the condition of ${label}`}
                                onClick={() => patchStep(step.key, { when: null })}
                              >
                                <X aria-hidden />
                              </IconButton>
                            </div>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="-ml-2.5 self-start text-text-secondary"
                            onClick={() => patchStep(step.key, { when: NEW_CONDITION })}
                          >
                            Add condition
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="self-start"
                  disabled={draft.steps.length >= MAX_STEPS}
                >
                  <Plus data-icon="inline-start" aria-hidden />
                  Add step
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="min-w-48">
                {toOptions(STEP_LABELS).map(({ value, label }) => (
                  <DropdownMenuItem
                    key={value}
                    onSelect={() =>
                      patch({
                        steps: [...draft.steps, keyed(newStep(value as WorkflowStep["type"]))],
                      })
                    }
                  >
                    {label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </Part>
        </div>

        <aside className="flex min-w-0 flex-col gap-8">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="workflow-name">Name</FieldLabel>
              <Input
                id="workflow-name"
                value={draft.name}
                required
                maxLength={80}
                placeholder="New job checklist"
                onChange={(event) => patch({ name: event.target.value })}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="workflow-workspace">Runs for jobs in</FieldLabel>
              <Choice
                id="workflow-workspace"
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
                <FieldLabel htmlFor="workflow-enabled">Turned on</FieldLabel>
                <FieldDescription>
                  Turning it off starts no new runs. Runs in progress continue.
                </FieldDescription>
              </div>
              <Switch
                id="workflow-enabled"
                checked={draft.enabled}
                onCheckedChange={(enabled) => patch({ enabled })}
              />
            </Field>
          </FieldGroup>

          {id !== null ? (
            <>
              <section>
                <h2 className="border-b border-border-default pb-2 text-sm font-semibold text-text-primary">
                  Recent runs
                </h2>
                {runs.length === 0 ? (
                  <p className="py-4 text-sm text-text-secondary">
                    Hasn&apos;t run yet. It starts with the next job that matches.
                  </p>
                ) : (
                  <RunList orgSlug={orgSlug} runs={runs} titleBy="job" canManage />
                )}
              </section>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button type="button" variant="outline" size="sm" className="self-start">
                    Delete workflow
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete {saved.name}?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Its runs are deleted too. Turn it off instead to keep the history.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Keep it</AlertDialogCancel>
                    <AlertDialogAction onClick={() => void remove()}>
                      Delete workflow
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </>
          ) : null}
        </aside>
      </div>
    </form>
  );
}

function Part({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string | null;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-baseline gap-3 border-b border-border-default pb-2">
        <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
        {hint ? <p className="text-[13px] text-text-secondary">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}
