import { describe, expect, test } from "bun:test";
import { PLAN_LIMITS } from "@/lib/hiring-plans";
import { toErrorResponse } from "@/lib/service-error";
import { assertPlanHasRoom, assertPlanIncludes } from "@/features/organization/server/plan";

function refusal(check: () => void) {
  try {
    check();
    return null;
  } catch (error) {
    return toErrorResponse(error);
  }
}

describe("plan checks", () => {
  test("Free is asked to upgrade", () => {
    const free = { slug: "acme", tier: "free" } as const;
    for (const feature of ["workflows", "agents", "reports"] as const) {
      const answer = refusal(() => assertPlanIncludes(free, feature));
      expect(answer?.status).toBe(402);
      expect(answer?.body).toMatchObject({ upgradeRequired: true, upgradeOrgSlug: "acme" });
    }
  });

  test("Pro can fill its limit, and is then pointed to Business", () => {
    const pro = { slug: "acme", tier: "pro" } as const;
    const { maxAgents } = PLAN_LIMITS.pro;
    expect(refusal(() => assertPlanHasRoom(pro, "agent_count", maxAgents - 1))).toBeNull();
    const answer = refusal(() => assertPlanHasRoom(pro, "agent_count", maxAgents));
    expect(answer?.status).toBe(402);
    expect(String(answer?.body.error)).toContain("Business");
  });

  test("Business is told its limit, without an upgrade it can't buy", () => {
    const business = { slug: "acme", tier: "business" } as const;
    const { maxAgentRunsPerDay } = PLAN_LIMITS.business;
    const answer = refusal(() => assertPlanHasRoom(business, "agent_runs", maxAgentRunsPerDay));
    expect(answer?.status).toBe(409);
    expect(answer?.body).not.toHaveProperty("upgradeRequired");
  });
});
