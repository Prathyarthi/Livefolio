"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useOrganization } from "@/features/organization/api/use-organization";
import { PageSkeleton } from "@/features/organization/components/workspace-ui";
import { orgPath } from "@/features/organization/lib/paths";
import { PLAN_LIMITS, planIncludes, type PlanFeature } from "@/lib/hiring-plans";

const LOCKED: Record<PlanFeature, { title: string; body: string }> = {
  workflows: {
    title: "Workflows are on Pro and above",
    body: "Email everyone who applies, post in Slack and create the same tasks for every new job, without anyone having to remember.",
  },
  agents: {
    title: "Agents are on Pro and above",
    body: "They review job descriptions, find candidates who are waiting and suggest what to do. You decide what happens.",
  },
  reports: {
    title: "Reports are on Pro and above",
    body: "See how long jobs spend in each stage, which ones are stuck and which tasks are overdue.",
  },
};

/** Shown instead of a feature that isn't on the company's plan. */
export function PlanLocked({ orgSlug, feature }: { orgSlug: string; feature: PlanFeature }) {
  const { data: org } = useOrganization(orgSlug);
  const { title, body } = LOCKED[feature];
  return (
    <div className="flex flex-col items-start gap-4 rounded-[var(--radius-lg)] border border-border-default bg-surface-raised p-6 md:p-8">
      <Lock className="size-4 text-text-muted" aria-hidden />
      <h2 className="text-xl font-semibold tracking-tight text-text-primary">{title}</h2>
      <p className="max-w-xl text-sm text-text-secondary">{body}</p>
      {org?.permissions.manageOrganization ? (
        <Button asChild>
          <Link href={orgPath(orgSlug, "billing")}>Upgrade to Pro</Link>
        </Button>
      ) : (
        <p className="text-sm text-text-secondary">An owner or admin can upgrade the plan.</p>
      )}
    </div>
  );
}

/** Shows a page only when the plan includes it. The server checks the same. */
export function PlanGate({
  orgSlug,
  feature,
  children,
}: {
  orgSlug: string;
  feature: PlanFeature;
  children: ReactNode;
}) {
  const { data: org, isLoading } = useOrganization(orgSlug);
  if (isLoading) return <PageSkeleton />;
  if (org?.planTier && !planIncludes(org.planTier, feature)) {
    return (
      <div className="mx-auto w-full max-w-[1200px] p-4 md:p-8">
        <PlanLocked orgSlug={orgSlug} feature={feature} />
      </div>
    );
  }
  return children;
}

/** How much of the plan's limit is used, and what to do once it's full. */
export function PlanUsage({
  orgSlug,
  feature,
  used,
}: {
  orgSlug: string;
  feature: "workflows" | "agents";
  used: number;
}) {
  const { data: org } = useOrganization(orgSlug);
  if (!org?.planTier) return null;
  const max = PLAN_LIMITS[org.planTier][feature === "workflows" ? "maxWorkflows" : "maxAgents"];
  return (
    <p className="text-[13px] text-text-secondary">
      {used} of {max} {feature} used.
      {used < max ? null : org.planTier === "pro" && org.permissions.manageOrganization ? (
        <>
          {" "}
          To add another, delete one or{" "}
          <Link
            href={orgPath(orgSlug, "billing")}
            className="text-text-primary underline underline-offset-4"
          >
            upgrade to Business
          </Link>
          .
        </>
      ) : (
        " To add another, delete one first."
      )}
    </p>
  );
}

/** False once the plan's limit is reached, or while it isn't known. */
export function usePlanHasRoom(
  orgSlug: string,
  feature: "workflows" | "agents",
  used: number | undefined,
) {
  const { data: org } = useOrganization(orgSlug);
  if (!org?.planTier || used === undefined) return false;
  return used < PLAN_LIMITS[org.planTier][feature === "workflows" ? "maxWorkflows" : "maxAgents"];
}
