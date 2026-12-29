"use client";

import Link from "next/link";
import { ChevronDown, Workflow } from "lucide-react";
import { toast } from "sonner";
import { BrandButton } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Switch } from "@/components/ui/switch";
import { useJobOptions } from "@/features/jobs/api/use-job-board";
import { formatRelativeTime } from "@/features/notifications/lib/time";
import {
  ListSkeleton,
  PageHeader,
  QueryError,
} from "@/features/organization/components/workspace-ui";
import { PlanUsage, usePlanHasRoom } from "@/features/organization/components/plan-gate";
import { workflowPath } from "@/features/organization/lib/paths";
import {
  useWorkflowAction,
  useWorkflows,
  type WorkflowSummary,
} from "@/features/workflows/api/use-workflows";
import { describeTrigger, workflowTemplates } from "@/features/workflows/lib/describe";

export function WorkflowsPage({ orgSlug }: { orgSlug: string }) {
  const { data, isLoading, error, refetch } = useWorkflows(orgSlug);
  const hasRoom = usePlanHasRoom(orgSlug, "workflows", data?.used);
  const { data: options } = useJobOptions(orgSlug);
  const stages = options?.stages ?? [];
  const newWorkflow = <NewWorkflow orgSlug={orgSlug} templates={workflowTemplates(stages)} />;

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 p-4 pb-12 md:p-8">
      <PageHeader
        title="Workflows"
        description="Steps that run by themselves when something happens to a job."
        actions={hasRoom && data && data.workflows.length > 0 ? newWorkflow : null}
      />
      {isLoading ? (
        <ListSkeleton rows={3} />
      ) : !data ? (
        <QueryError error={error} onRetry={() => void refetch()} />
      ) : data.workflows.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Workflow aria-hidden />
            </EmptyMedia>
            <EmptyTitle>No workflows yet</EmptyTitle>
            <EmptyDescription>
              Start from a template, such as adding the same tasks to every new job. You can
              change every step.
            </EmptyDescription>
          </EmptyHeader>
          {hasRoom ? <EmptyContent>{newWorkflow}</EmptyContent> : null}
        </Empty>
      ) : (
        <ul className="divide-y divide-border-default border-y border-border-default">
          {data.workflows.map((workflow) => (
            <WorkflowRow
              key={workflow.id}
              orgSlug={orgSlug}
              workflow={workflow}
              trigger={options ? describeTrigger(workflow.definition, stages) : ""}
            />
          ))}
        </ul>
      )}
      {data ? <PlanUsage orgSlug={orgSlug} feature="workflows" used={data.used} /> : null}
    </div>
  );
}

function NewWorkflow({
  orgSlug,
  templates,
}: {
  orgSlug: string;
  templates: ReturnType<typeof workflowTemplates>;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <BrandButton>
          New workflow
          <ChevronDown data-icon="inline-end" aria-hidden />
        </BrandButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        {templates.map((template) => (
          <DropdownMenuItem key={template.id} asChild>
            <Link
              href={`${workflowPath(orgSlug, "new")}?template=${template.id}`}
              className="flex flex-col items-start gap-0.5"
            >
              <span className="font-medium">{template.name}</span>
              <span className="text-[13px] text-text-secondary">{template.description}</span>
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={workflowPath(orgSlug, "new")}>Start from scratch</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function WorkflowRow({
  orgSlug,
  workflow,
  trigger,
}: {
  orgSlug: string;
  workflow: WorkflowSummary;
  trigger: string;
}) {
  const action = useWorkflowAction(orgSlug);
  // Shows the new position right away, and falls back if the server refuses.
  const enabled =
    action.isPending && action.variables.type === "toggle"
      ? action.variables.enabled
      : workflow.enabled;

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1 py-3 text-sm md:grid-cols-[minmax(0,1fr)_11rem_13rem_auto]">
      <div className="min-w-0">
        {workflow.canEdit ? (
          <Link
            href={workflowPath(orgSlug, workflow.id)}
            className="font-medium text-text-primary underline-offset-4 hover:underline"
          >
            {workflow.name}
          </Link>
        ) : (
          <span className="font-medium text-text-primary">{workflow.name}</span>
        )}
        <p className="truncate text-[13px] text-text-secondary">
          {trigger}
          {workflow.canEdit ? "" : ". Managed by owners and admins"}
        </p>
      </div>
      <p className="row-start-2 truncate text-[13px] text-text-secondary md:row-start-auto">
        {workflow.workspace?.name ?? "All workspaces"}
      </p>
      <p className="row-start-3 text-[13px] text-text-secondary md:row-start-auto">
        {workflow.lastRunAt
          ? `${workflow.runs} ${workflow.runs === 1 ? "run" : "runs"}, last ${formatRelativeTime(workflow.lastRunAt)}`
          : "Hasn't run yet"}
        {workflow.failures > 0 ? (
          <span className="block text-danger">{workflow.failures} stopped early</span>
        ) : null}
      </p>
      <Switch
        aria-label={`Turn on ${workflow.name}`}
        className="col-start-2 row-start-1 md:col-start-auto md:row-start-auto"
        checked={enabled}
        disabled={!workflow.canEdit || action.isPending}
        onCheckedChange={(next) =>
          action.mutate(
            { type: "toggle", id: workflow.id, enabled: next },
            { onError: (error) => toast.error(error.message) },
          )
        }
      />
    </li>
  );
}
