/**
 * Per-seat hiring plans (Free / Pro / Business) and pure seat + limit math.
 * Candidate Pro lives in lib/pricing.ts and is unchanged.
 */
import type { BillingInterval, PlanAmount } from "@/lib/pricing";

export type HiringPlanSlug = "free" | "pro" | "business";
export type OrgPlanTier = HiringPlanSlug;
export type PaidHiringPlan = Exclude<HiringPlanSlug, "free">;

/** Per-seat prices. Yearly is charged once per year per seat. */
export const HIRING_SEAT_PRICING: Record<PaidHiringPlan, Record<BillingInterval, PlanAmount>> = {
  pro: {
    monthly: { inr: 2999, usd: 39 },
    quarterly: { inr: 8499, usd: 109 },
    yearly: { inr: 29988, usd: 420 },
  },
  business: {
    monthly: { inr: 4999, usd: 59 },
    quarterly: { inr: 14199, usd: 165 },
    yearly: { inr: 50388, usd: 600 },
  },
};

/** Pro: open (published or paused) jobs allowed per workspace. Drafts are unlimited. */
export const PRO_OPEN_JOBS_PER_WORKSPACE = 5;
/** Pro: workspaces per organization. */
export const PRO_MAX_WORKSPACES = 5;
export const MAX_SEATS = 200;

export type PlanLimits = {
  /** null = unlimited */
  maxOpenJobs: number | null;
  /** Open jobs allowed in a single workspace. null = unlimited */
  maxOpenJobsPerWorkspace: number | null;
  maxWorkspaces: number | null;
  /** Fixed seat cap for free; paid plans use the purchased seat count. */
  includedSeats: number | null;
  /** Talent search (opted-in candidates). Pro and above. */
  talentSearch: boolean;
  /** Time in stage, stuck jobs and overdue tasks. Pro and above. */
  reports: boolean;
  /** Per organization. 0 = not on this plan. */
  maxWorkflows: number;
  maxAgents: number;
  /** Per organization, over the last 24 hours. */
  maxAgentRunsPerDay: number;
};

export const PLAN_LIMITS: Record<OrgPlanTier, PlanLimits> = {
  free: {
    maxOpenJobs: 1,
    maxOpenJobsPerWorkspace: null,
    maxWorkspaces: 1,
    includedSeats: 1,
    talentSearch: false,
    reports: false,
    maxWorkflows: 0,
    maxAgents: 0,
    maxAgentRunsPerDay: 0,
  },
  pro: {
    maxOpenJobs: null,
    maxOpenJobsPerWorkspace: PRO_OPEN_JOBS_PER_WORKSPACE,
    maxWorkspaces: PRO_MAX_WORKSPACES,
    includedSeats: null,
    talentSearch: true,
    reports: true,
    maxWorkflows: 10,
    maxAgents: 5,
    maxAgentRunsPerDay: 25,
  },
  business: {
    maxOpenJobs: null,
    maxOpenJobsPerWorkspace: null,
    maxWorkspaces: null,
    includedSeats: null,
    talentSearch: true,
    reports: true,
    maxWorkflows: 50,
    maxAgents: 50,
    maxAgentRunsPerDay: 100,
  },
};

/** Talent search is Pro and above (Enterprise is a Business org with a custom contract). */
export function canUseTalentSearch(tier: OrgPlanTier): boolean {
  return PLAN_LIMITS[tier].talentSearch;
}

export type PlanFeature = "workflows" | "agents" | "reports";

export function planIncludes(tier: OrgPlanTier, feature: PlanFeature): boolean {
  const limits = PLAN_LIMITS[tier];
  if (feature === "reports") return limits.reports;
  return (feature === "workflows" ? limits.maxWorkflows : limits.maxAgents) > 0;
}

/** Both paid plans start from 1 seat. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function minSeatsFor(_plan: PaidHiringPlan): number {
  return 1;
}

/**
 * Whether one more job can be opened, given current open counts (excluding the job being opened).
 * Over-limit orgs (e.g. after a downgrade) keep what they have; only new openings are blocked.
 */
export function openJobBlockReason(
  tier: OrgPlanTier,
  counts: { orgOpen: number; workspaceOpen: number },
): "job" | "workspace_job" | null {
  const limits = PLAN_LIMITS[tier];
  if (limits.maxOpenJobs !== null && counts.orgOpen >= limits.maxOpenJobs) return "job";
  if (limits.maxOpenJobsPerWorkspace !== null && counts.workspaceOpen >= limits.maxOpenJobsPerWorkspace) {
    return "workspace_job";
  }
  return null;
}

export function parsePaidHiringPlan(value: unknown): PaidHiringPlan | null {
  return value === "pro" || value === "business" ? value : null;
}

/** Clamp a requested seat count to the plan minimum and a sane maximum. */
export function normalizeSeats(plan: PaidHiringPlan, requested: unknown): number {
  const n = typeof requested === "number" ? requested : Number(requested);
  const whole = Number.isFinite(n) ? Math.floor(n) : minSeatsFor(plan);
  return Math.min(MAX_SEATS, Math.max(minSeatsFor(plan), whole));
}

/** Tier for an org given its subscription fields. A paid org without a stored plan falls back to Pro. */
export function resolvePlanTier(input: {
  paid: boolean;
  subscriptionPlan?: string | null;
}): OrgPlanTier {
  if (!input.paid) return "free";
  const plan = parsePaidHiringPlan(input.subscriptionPlan);
  return plan ?? "pro";
}

/** Seat cap for a tier: null = unlimited. */
export function seatCap(tier: OrgPlanTier, paidSeats?: number | null): number | null {
  if (tier === "free") return PLAN_LIMITS.free.includedSeats;
  const min = minSeatsFor(tier);
  return Math.max(min, paidSeats ?? min);
}

/** Seats used = active members + pending, unexpired invites. */
export function seatsUsed(activeMembers: number, pendingInvites: number): number {
  return Math.max(0, activeMembers) + Math.max(0, pendingInvites);
}

export function canAddSeatHolder(used: number, cap: number | null, adding = 1): boolean {
  return cap === null || used + adding <= cap;
}

/** Total charged per billing period for `seats`. */
export function periodTotal(plan: PaidHiringPlan, interval: BillingInterval, seats: number, currency: "inr" | "usd"): number {
  return HIRING_SEAT_PRICING[plan][interval][currency] * seats;
}

/** Monthly-equivalent per-seat price, e.g. yearly ₹29,988 → ₹2,499. */
export function monthlyEquivalent(plan: PaidHiringPlan, interval: BillingInterval, currency: "inr" | "usd"): number {
  const months = interval === "monthly" ? 1 : interval === "quarterly" ? 3 : 12;
  return Math.round(HIRING_SEAT_PRICING[plan][interval][currency] / months);
}

/** Savings vs paying monthly for the same period, in percent. */
export function savingsPercent(plan: PaidHiringPlan, interval: BillingInterval, currency: "inr" | "usd"): number | null {
  if (interval === "monthly") return null;
  const months = interval === "quarterly" ? 3 : 12;
  const full = HIRING_SEAT_PRICING[plan].monthly[currency] * months;
  return Math.round((1 - HIRING_SEAT_PRICING[plan][interval][currency] / full) * 100);
}

export const HIRING_PLAN_NAMES: Record<OrgPlanTier, string> = {
  free: "Free",
  pro: "Pro",
  business: "Business",
};

export type HiringPlanFeature = { label: string; note?: string };

/** Core hiring workflow, included on every plan (Free through Enterprise). */
export const HIRING_CORE_FEATURES: HiringPlanFeature[] = [
  { label: "Ranking on proof, with plain “why this rank” reasons" },
  { label: "References you can switch on in ranking" },
  { label: "Compare candidates side by side" },
  { label: "Pool gap report" },
  { label: "Pipeline stages and shortlist" },
  { label: "Job board with your own stages and tasks" },
];

export type HiringDisplayPlan = HiringPlanSlug | "enterprise";

export const HIRING_DISPLAY_PLANS: HiringDisplayPlan[] = ["free", "pro", "business", "enterprise"];

function limitCount(n: number | null, one: string, many: string): string {
  if (n === null) return `Unlimited ${many}`;
  return `${n} ${n === 1 ? one : many}`;
}

/** Limit lines, derived from PLAN_LIMITS so the copy matches what is enforced. */
export function planLimitLines(plan: HiringDisplayPlan): string[] {
  if (plan === "enterprise") {
    return ["Custom seat volume", "Unlimited open jobs", "Unlimited workspaces"];
  }
  const limits = PLAN_LIMITS[plan];
  const seats =
    plan === "free" ? limitCount(limits.includedSeats, "seat", "seats") : `Per seat, from ${minSeatsFor(plan)} seat`;
  const jobs =
    limits.maxOpenJobsPerWorkspace !== null
      ? `Up to ${limits.maxOpenJobsPerWorkspace} open jobs per workspace`
      : limits.maxOpenJobs === null
        ? "Unlimited open jobs"
        : `${limitCount(limits.maxOpenJobs, "open job", "open jobs")} (unlimited drafts)`;
  const workspaces =
    limits.maxWorkspaces === null
      ? "Unlimited workspaces"
      : limits.maxWorkspaces === 1
        ? "1 workspace"
        : `Up to ${limits.maxWorkspaces} workspaces`;
  return [seats, jobs, workspaces];
}

export type HiringPlanDisplay = {
  name: string;
  note: string;
  cta: string;
  /** Heading above `features`, e.g. "Everything in Free, plus". */
  featuresHeading: string;
  features: HiringPlanFeature[];
};

/**
 * Single source of truth for plan cards on /recruiters, the billing page and the FAQ.
 * Each paid tier lists only what it adds on top of the previous one.
 */
export const HIRING_PLAN_DISPLAY: Record<HiringDisplayPlan, HiringPlanDisplay> = {
  free: {
    name: "Free",
    note: "One recruiter, one open role",
    cta: "Start free",
    featuresHeading: "Included on every plan",
    features: HIRING_CORE_FEATURES,
  },
  pro: {
    name: "Pro",
    note: "For founders and small hiring teams",
    cta: "Start hiring",
    featuresHeading: "Everything in Free, plus",
    features: [
      { label: "Talent search (candidates who opted in)" },
      { label: `${PLAN_LIMITS.pro.maxWorkflows} workflows with email, Slack and webhooks` },
      {
        label: `${PLAN_LIMITS.pro.maxAgents} agents, ready-made or your own (${PLAN_LIMITS.pro.maxAgentRunsPerDay} runs a day)`,
      },
      { label: "Reports on stuck jobs and overdue tasks" },
      { label: "Invite teammates to share the pipeline" },
      { label: "Priority support" },
    ],
  },
  business: {
    name: "Business",
    note: "For teams hiring across brands or regions",
    cta: "Start hiring",
    featuresHeading: "Everything in Pro, plus",
    features: [
      {
        label: `${PLAN_LIMITS.business.maxWorkflows} workflows and ${PLAN_LIMITS.business.maxAgents} agents (${PLAN_LIMITS.business.maxAgentRunsPerDay} runs a day)`,
      },
      { label: "Priority verified-company review" },
      { label: "Onboarding help" },
      { label: "Invoice billing on request" },
    ],
  },
  enterprise: {
    name: "Enterprise",
    note: "For larger hiring teams with procurement needs",
    cta: "Contact sales",
    featuresHeading: "Everything in Business, plus",
    features: [
      { label: "Custom contract and invoicing" },
      { label: "Dedicated support contact" },
      { label: "Guided onboarding for your team" },
    ],
  },
};

/**
 * Enterprise is display-only: no Razorpay plan, no checkout, no entitlement tier.
 * Everything here is a service promise handled by the team, phrased "on request".
 */
export const ENTERPRISE_PLAN = {
  name: HIRING_PLAN_DISPLAY.enterprise.name,
  priceLabel: "Custom",
  priceNote: "Annual contract · volume pricing",
  cta: HIRING_PLAN_DISPLAY.enterprise.cta,
  note: HIRING_PLAN_DISPLAY.enterprise.note,
  features: HIRING_PLAN_DISPLAY.enterprise.features,
} as const;

/** mailto link for Enterprise enquiries. */
export function enterpriseContactHref(email: string): string {
  const subject = encodeURIComponent("Livefolio Hiring — Enterprise enquiry");
  const body = encodeURIComponent(
    "Company:\nApprox. number of recruiters / hiring managers:\nWhat you need (seats, invoicing, onboarding):\n",
  );
  return `mailto:${email}?subject=${subject}&body=${body}`;
}
