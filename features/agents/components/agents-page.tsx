"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ChartNoAxesColumn, FileText, MessageSquare, UserSearch, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { BrandButton, Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useAgentAction, useAgents, type AgentSummary } from "@/features/agents/api/use-agents";
import { AGENT_TEMPLATES } from "@/features/agents/lib/agent";
import { planIncludes } from "@/lib/hiring-plans";
import { formatRelativeTime } from "@/features/notifications/lib/time";
import { useOrganization } from "@/features/organization/api/use-organization";
import {
  ListSkeleton,
  PageHeader,
  QueryError,
} from "@/features/organization/components/workspace-ui";
import { PlanLocked, PlanUsage, usePlanHasRoom } from "@/features/organization/components/plan-gate";
import { agentPath, agentsPath } from "@/features/organization/lib/paths";

const TEMPLATE_ICONS: Record<string, LucideIcon> = {
  "job-description": FileText,
  insights: ChartNoAxesColumn,
  "follow-up": MessageSquare,
};

export function AgentsPage({ orgSlug }: { orgSlug: string }) {
  const { data: org } = useOrganization(orgSlug);
  const locked = org?.planTier ? !planIncludes(org.planTier, "agents") : false;
  const { data, isLoading, error, refetch } = useAgents(orgSlug, Boolean(org) && !locked);
  const hasRoom = usePlanHasRoom(orgSlug, "agents", data?.used);
  const canSetUp = org?.permissions.manageWorkflows ?? false;
  const canCreate = canSetUp && hasRoom;

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-10 p-4 pb-12 md:p-8">
      <PageHeader
        title="Agents"
        description="AI that reads your hiring records and suggests what to do. You decide what happens."
        actions={
          canCreate ? (
            <BrandButton asChild>
              <Link href={agentsPath(orgSlug, "new")}>New agent</Link>
            </BrandButton>
          ) : null
        }
      />

      {locked ? (
        <PlanLocked orgSlug={orgSlug} feature="agents" />
      ) : (
        <Section title="Your agents">
          {isLoading || !org ? (
            <ListSkeleton rows={2} className="mt-4" />
          ) : !data ? (
            <QueryError className="mt-4" error={error} onRetry={() => void refetch()} />
          ) : data.agents.length === 0 ? (
            <p className="py-4 text-sm text-text-secondary">
              {canSetUp
                ? "No agents yet. Set one up from the library below, or write your own."
                : "No agents yet. An owner, admin or recruitment lead can set one up."}
            </p>
          ) : (
            <ul className="divide-y divide-border-default border-b border-border-default">
              {data.agents.map((agent) => (
                <AgentRow key={agent.id} orgSlug={orgSlug} agent={agent} />
              ))}
            </ul>
          )}
          {canSetUp && data ? (
            <div className="pt-3">
              <PlanUsage orgSlug={orgSlug} feature="agents" used={data.used} />
            </div>
          ) : null}
        </Section>
      )}

      <Section title="Library">
        <ul className="divide-y divide-border-default border-b border-border-default">
          <LibraryRow
            icon={UserSearch}
            name="Hiring agent"
            category="Candidate management"
            description="Turns a short brief into a job and a shortlist, and drafts the invites."
            action={
              <Button asChild variant="outline" size="sm">
                <Link href={agentPath(orgSlug)}>Open</Link>
              </Button>
            }
          />
          {AGENT_TEMPLATES.map((template) => (
            <LibraryRow
              key={template.id}
              icon={TEMPLATE_ICONS[template.id] ?? FileText}
              name={template.name}
              category={template.category}
              description={template.description}
              action={
                canCreate ? (
                  <Button asChild variant="outline" size="sm">
                    <Link
                      href={`${agentsPath(orgSlug, "new")}?template=${template.id}`}
                      aria-label={`Set up ${template.name}`}
                    >
                      Set up
                    </Link>
                  </Button>
                ) : null
              }
            />
          ))}
        </ul>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="border-b border-border-default pb-2 text-sm font-semibold text-text-primary">
        {title}
      </h2>
      {children}
    </section>
  );
}

function LibraryRow({
  icon: Icon,
  name,
  category,
  description,
  action,
}: {
  icon: LucideIcon;
  name: string;
  category: string;
  description: string;
  action: ReactNode;
}) {
  return (
    <li className="flex items-center gap-4 py-3 text-sm">
      <Icon className="size-4 shrink-0 text-text-muted" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-text-primary">{name}</p>
        <p className="text-[13px] text-text-secondary">{description}</p>
      </div>
      <p className="hidden w-44 shrink-0 text-[13px] text-text-secondary md:block">{category}</p>
      <div className="flex w-20 shrink-0 justify-end">{action}</div>
    </li>
  );
}

function AgentRow({ orgSlug, agent }: { orgSlug: string; agent: AgentSummary }) {
  const action = useAgentAction(orgSlug);
  // Shows the new position right away, and falls back if the server refuses.
  const enabled =
    action.isPending && action.variables.type === "toggle"
      ? action.variables.enabled
      : agent.enabled;

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1 py-3 text-sm md:grid-cols-[minmax(0,1fr)_11rem_13rem_auto]">
      <div className="min-w-0">
        <Link
          href={agentsPath(orgSlug, agent.id)}
          className="font-medium text-text-primary underline-offset-4 hover:underline"
        >
          {agent.name}
        </Link>
        {agent.description ? (
          <p className="truncate text-[13px] text-text-secondary">{agent.description}</p>
        ) : null}
      </div>
      <p className="row-start-2 truncate text-[13px] text-text-secondary md:row-start-auto">
        {agent.workspace?.name ?? "All workspaces"}
      </p>
      <p className="row-start-3 text-[13px] text-text-secondary md:row-start-auto">
        {agent.lastRunAt
          ? `${agent.runs} ${agent.runs === 1 ? "run" : "runs"}, last ${formatRelativeTime(agent.lastRunAt)}`
          : "Hasn't run yet"}
        {agent.pending > 0 ? (
          <span className="block font-medium text-text-primary">{agent.pending} to review</span>
        ) : null}
      </p>
      <Switch
        aria-label={`Turn on ${agent.name}`}
        className="col-start-2 row-start-1 md:col-start-auto md:row-start-auto"
        checked={enabled}
        disabled={!agent.canEdit || action.isPending}
        onCheckedChange={(next) =>
          action.mutate(
            { type: "toggle", id: agent.id, enabled: next },
            { onError: (failure) => toast.error(failure.message) },
          )
        }
      />
    </li>
  );
}
