"use client";

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAgentAction, useJobAgents } from "@/features/agents/api/use-agents";
import { AgentRunList } from "@/features/agents/components/agent-run-list";
import { useJobWorkspace } from "@/features/jobs/components/workspace/job-context";
import { useOrganization } from "@/features/organization/api/use-organization";
import { ListSkeleton, QueryError } from "@/features/organization/components/workspace-ui";
import { agentsPath } from "@/features/organization/lib/paths";

/** Runs agents on this job, and shows what they found and suggested. */
export function JobAgentsTab() {
  const { orgSlug, job, canManage } = useJobWorkspace();
  if (!canManage) {
    return (
      <p className="mx-auto w-full max-w-[1200px] p-4 text-sm text-text-secondary md:p-8">
        Only recruiters, admins and owners can run agents on a job.
      </p>
    );
  }
  return (
    <div className="mx-auto w-full max-w-[1200px] p-4 pb-12 md:p-8">
      <JobAgents orgSlug={orgSlug} jobId={job.id} />
    </div>
  );
}

function JobAgents({ orgSlug, jobId }: { orgSlug: string; jobId: string }) {
  const { data: org } = useOrganization(orgSlug);
  const { data, isLoading, error, refetch } = useJobAgents(orgSlug, jobId);
  const action = useAgentAction(orgSlug);

  if (isLoading) return <ListSkeleton rows={3} />;
  if (!data) return <QueryError error={error} onRetry={() => void refetch()} />;
  return (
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
              Run an agent
              <ChevronDown data-icon="inline-end" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-80 max-w-[calc(100vw-2rem)]">
            {data.startable.map((agent) => (
              <DropdownMenuItem
                key={agent.id}
                className="flex-col items-start gap-0.5"
                onSelect={() =>
                  action.mutate(
                    { type: "run", id: agent.id, on: { jobId } },
                    { onError: (failure) => toast.error(failure.message) },
                  )
                }
              >
                <span>{agent.name}</span>
                {agent.description ? (
                  <span className="text-xs text-text-secondary">{agent.description}</span>
                ) : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <p className="py-2 text-sm text-text-secondary">
          No agent can run on this job yet.{" "}
          {org?.permissions.manageWorkflows ? (
            <Link
              href={agentsPath(orgSlug)}
              className="text-text-primary underline underline-offset-4"
            >
              Set one up
            </Link>
          ) : (
            "An owner, admin or recruitment lead can set one up."
          )}
        </p>
      )}
      {data.runs.length > 0 ? (
        <AgentRunList orgSlug={orgSlug} runs={data.runs} titleBy="agent" />
      ) : data.startable.length > 0 ? (
        <p className="py-2 text-sm text-text-secondary">
          No agent has run on this job yet. What they find and suggest will be listed here.
        </p>
      ) : null}
    </div>
  );
}
