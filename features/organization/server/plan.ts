import {
  PLAN_LIMITS,
  planIncludes,
  type OrgPlanTier,
  type PlanFeature,
} from "@/lib/hiring-plans";
import { OrgPlanLimitError } from "@/lib/org-entitlements";
import { ServiceError } from "@/lib/service-error";

type Company = { slug: string; tier: OrgPlanTier };

export function assertPlanIncludes({ slug, tier }: Company, feature: PlanFeature) {
  if (!planIncludes(tier, feature)) throw new OrgPlanLimitError(feature, slug, tier);
}

const COUNTED = {
  workflow_count: { max: "maxWorkflows", full: (max: number) => `You can have up to ${max} workflows` },
  agent_count: { max: "maxAgents", full: (max: number) => `You can have up to ${max} agents` },
  agent_runs: {
    max: "maxAgentRunsPerDay",
    full: (max: number) => `Agents can run ${max} times a day. Try again later.`,
  },
} as const;

/**
 * Refuses one more when `used` has reached the plan's limit. What a company
 * already has stays after a downgrade; it only can't add to it.
 */
export function assertPlanHasRoom(
  { slug, tier }: Company,
  kind: keyof typeof COUNTED,
  used: number,
) {
  const { max: key, full } = COUNTED[kind];
  const max = PLAN_LIMITS[tier][key];
  if (used < max) return;
  if (tier === "business") throw new ServiceError(409, full(max));
  throw new OrgPlanLimitError(kind, slug, tier);
}
