"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { BrandButton, Button } from "@/components/ui/button";
import { useAgent, useAgentAction, type AgentDetail } from "@/features/agents/api/use-agents";
import { AgentRunList } from "@/features/agents/components/agent-run-list";
import { describeConfig, parseConfig } from "@/features/agents/lib/agent";
import { useOrganization } from "@/features/organization/api/use-organization";
import {
  PageHeader,
  PageSkeleton,
  QueryError,
} from "@/features/organization/components/workspace-ui";
import { agentsPath, orgJobsPath } from "@/features/organization/lib/paths";
import { Choice } from "@/features/workflows/components/step-fields";

/** What an agent does, and what it found and suggested each time. */
export function AgentPage({ orgSlug, id }: { orgSlug: string; id: string }) {
  const { data: agent, isLoading, error, refetch } = useAgent(orgSlug, id);
  if (isLoading) return <PageSkeleton />;
  if (!agent) {
    return (
      <div className="p-4 md:p-8">
        <QueryError error={error} onRetry={() => void refetch()} />
      </div>
    );
  }
  const config = parseConfig(agent.config);
  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-8 p-4 pb-12 md:p-8">
      <PageHeader
        title={agent.name}
        description={agent.description}
        actions={
          agent.canEdit ? (
            <>
              <Button asChild variant="ghost">
                <Link href={`${agentsPath(orgSlug, "new")}?copy=${agent.id}`}>Duplicate</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href={agentsPath(orgSlug, agent.id, "edit")}>Edit</Link>
              </Button>
            </>
          ) : null
        }
      />
      <div className="grid items-start gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-8">
          {!config ? (
            <p className="text-sm text-text-secondary">This agent needs to be set up again.</p>
          ) : !agent.enabled ? (
            <p className="text-sm text-text-secondary">Turn this agent on to run it.</p>
          ) : config.target === "workspace" ? (
            <RunForm orgSlug={orgSlug} agent={agent} />
          ) : (
            <p className="text-sm text-text-secondary">
              To run it, open one of your{" "}
              <Link
                href={orgJobsPath(orgSlug)}
                className="text-text-primary underline underline-offset-4"
              >
                jobs
              </Link>{" "}
              and go to its Agents tab.
            </p>
          )}
          <section>
            <h2 className="border-b border-border-default pb-2 text-sm font-semibold text-text-primary">
              Runs
            </h2>
            {agent.runs.length === 0 ? (
              <p className="py-4 text-sm text-text-secondary">
                Hasn&apos;t run yet. Each run will be listed here with what it read, found and
                suggested.
              </p>
            ) : (
              <AgentRunList orgSlug={orgSlug} runs={agent.runs} titleBy="target" />
            )}
          </section>
        </div>
        {config ? (
          <aside className="flex min-w-0 flex-col gap-4 text-sm text-text-secondary">
            <h2 className="border-b border-border-default pb-2 font-semibold text-text-primary">
              What it does
            </h2>
            <ul className="flex flex-col gap-1.5">
              {describeConfig(config).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p className="whitespace-pre-wrap break-words">{config.instructions}</p>
          </aside>
        ) : null}
      </div>
    </div>
  );
}

/** Runs an agent that looks at a whole workspace. The others run from a job. */
function RunForm({ orgSlug, agent }: { orgSlug: string; agent: AgentDetail }) {
  const { data: org } = useOrganization(orgSlug);
  const action = useAgentAction(orgSlug);
  const workspaces = (org?.workspaces ?? []).filter(
    (item) => !agent.workspaceId || item.id === agent.workspaceId,
  );
  const [chosen, setChosen] = useState<string | null>(null);
  const workspaceId = chosen ?? workspaces[0]?.id ?? null;

  if (org && !org.permissions.viewReports) {
    return (
      <p className="text-sm text-text-secondary">
        Only owners, admins and recruitment leads can run this agent.
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Choice
        label="Workspace"
        placeholder="Choose a workspace"
        value={workspaceId ?? ""}
        options={workspaces.map((item) => ({ value: item.id, label: item.name }))}
        onChange={setChosen}
      />
      <BrandButton
        type="button"
        disabled={!workspaceId || action.isPending}
        onClick={() =>
          workspaceId &&
          action.mutate(
            { type: "run", id: agent.id, on: { workspaceId } },
            { onError: (failure) => toast.error(failure.message) },
          )
        }
      >
        {action.isPending ? "Starting…" : "Run agent"}
      </BrandButton>
    </div>
  );
}
