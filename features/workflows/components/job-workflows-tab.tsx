"use client";

import { ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useJobWorkspace } from "@/features/jobs/components/workspace/job-context";
import { ListSkeleton, QueryError } from "@/features/organization/components/workspace-ui";
import { useJobWorkflows, useWorkflowAction } from "@/features/workflows/api/use-workflows";
import { RunList } from "@/features/workflows/components/run-list";

export function JobWorkflowsTab() {
  const { orgSlug, job } = useJobWorkspace();
  const { data, isLoading, error, refetch } = useJobWorkflows(orgSlug, job.id);
  const action = useWorkflowAction(orgSlug);

  return (
    <div className="mx-auto w-full max-w-[1200px] p-4 pb-12 md:p-8">
      {isLoading ? (
        <ListSkeleton rows={3} />
      ) : !data ? (
        <QueryError error={error} onRetry={() => void refetch()} />
      ) : (
        <div className="flex max-w-3xl flex-col gap-2">
          {data.startable.length > 0 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="self-start"
                  disabled={action.isPending}
                >
                  Run a workflow
                  <ChevronDown data-icon="inline-end" aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="min-w-48">
                {data.startable.map((workflow) => (
                  <DropdownMenuItem
                    key={workflow.id}
                    onSelect={() =>
                      action.mutate(
                        { type: "start", jobId: job.id, workflowId: workflow.id },
                        {
                          onSuccess: () => toast.success(`Started ${workflow.name}`),
                          onError: (failure) => toast.error(failure.message),
                        },
                      )
                    }
                  >
                    {workflow.name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          {data.runs.length === 0 ? (
            <p className="py-2 text-sm text-text-secondary">
              No workflow has run on this job yet. Each run will be listed here with what it did.
            </p>
          ) : (
            <RunList
              orgSlug={orgSlug}
              runs={data.runs}
              titleBy="workflow"
              canManage={data.canManageRuns}
            />
          )}
        </div>
      )}
    </div>
  );
}
