import { createHmac, timingSafeEqual } from "crypto";
import Elysia, { t } from "elysia";
import Razorpay from "razorpay";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import {
  areRazorpayKeysConfigured,
  getAvailableOrgSeatIntervals,
  getOrgSeatPlanId,
  isOrgSeatCheckoutReady,
  parseBillingInterval,
} from "@/lib/billing";
import {
  getExpectedOrgSeatPlanDefinition,
  getIntervalForPlanId,
  getSubscriptionTotalCount,
} from "@/lib/billing-lifecycle";
import {
  minSeatsFor,
  normalizeSeats,
  parsePaidHiringPlan,
  seatsUsed,
} from "@/lib/hiring-plans";
import {
  countSeatHolders,
  ORG_BILLING_SELECT,
  orgPlanTier,
  resolveOrgAccess,
} from "@/lib/org-entitlements";
import { enforceCheckoutRateLimit } from "@/lib/billing-rate-limit";
import {
  requireOrgAdmin,
  requireOrgMember,
} from "@/features/organization/lib/org-access";
import { canManageOrganization } from "@/features/organization/lib/permissions";

const DAY_MS = 24 * 60 * 60 * 1000;

type RazorpayFailure = {
  statusCode?: number;
  message?: string;
  error?: { code?: string; description?: string; reason?: string; field?: string };
};

function getCheckoutError(error: unknown) {
  const failure = error as RazorpayFailure;
  const message =
    failure.error?.description ||
    failure.message ||
    "Failed to create Razorpay subscription checkout.";
  const status =
    typeof failure.statusCode === "number" &&
    failure.statusCode >= 400 &&
    failure.statusCode < 500
      ? failure.statusCode
      : 500;
  return {
    status,
    message,
    code: failure.error?.code,
    reason: failure.error?.reason,
    field: failure.error?.field,
  };
}

function verifySubscriptionPaymentSignature(
  paymentId: string,
  subscriptionId: string,
  signature: string,
  secret: string,
) {
  const expected = createHmac("sha256", secret)
    .update(`${paymentId}|${subscriptionId}`)
    .digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const orgBilling = new Elysia({ prefix: "/org-billing" })
  .onError(({ code, error, request, set }) => {
    if (code === "PARSE") {
      set.status = 400;
      return { error: "Invalid JSON payload." };
    }
    if (code === "VALIDATION" || code === "NOT_FOUND") return;
    console.error(
      `[org-billing] ${request.method} ${new URL(request.url).pathname} failed`,
      error,
    );
    set.status = 500;
    return { error: "Something went wrong. Please try again." };
  })
  .get(
    "/me",
    async (ctx) => {
      const session = await getSession(ctx.request);
      if (!session?.userId) {
        ctx.set.status = 401;
        return { error: "Unauthorized" };
      }

      const orgSlug =
        typeof ctx.query.orgSlug === "string" ? ctx.query.orgSlug.trim() : "";
      if (!orgSlug) {
        ctx.set.status = 400;
        return { error: "orgSlug is required." };
      }

      const org = await prisma.organization.findUnique({
        where: { slug: orgSlug },
        select: {
          id: true,
          slug: true,
          name: true,
          subscriptionStatus: true,
          subscriptionCancelAtPeriodEnd: true,
          subscriptionCurrentPeriodEnd: true,
          subscriptionPlan: true,
          subscriptionSeats: true,
          razorpaySubscriptionId: true,
        },
      });
      if (!org) {
        ctx.set.status = 404;
        return { error: "Organization not found." };
      }

      const membership = await requireOrgMember(org.id, session.userId);
      if (!membership) {
        ctx.set.status = 403;
        return { error: "Forbidden" };
      }

      const access = await resolveOrgAccess(org);
      const proIntervals = getAvailableOrgSeatIntervals("pro");
      const currentSub = org.razorpaySubscriptionId
        ? await prisma.billingSubscription.findUnique({
            where: { providerSubscriptionId: org.razorpaySubscriptionId },
            select: {
              interval: true,
              createdAt: true,
              payments: {
                where: { status: "captured" },
                orderBy: { createdAt: "desc" },
                take: 1,
                select: { createdAt: true },
              },
            },
          })
        : null;
      const now = Date.now();
      const [workflows, agents, agentRuns] = await Promise.all([
        prisma.workflow.count({ where: { organizationId: org.id } }),
        prisma.agent.count({ where: { organizationId: org.id } }),
        prisma.agentRun.count({
          where: { organizationId: org.id, createdAt: { gte: new Date(now - DAY_MS) } },
        }),
      ]);
      const periodEnd = org.subscriptionCurrentPeriodEnd;
      const businessIntervals = getAvailableOrgSeatIntervals("business");
      const sub = (org.subscriptionStatus ?? "").toLowerCase();
      const subscription =
        sub === "active"
          ? {
              status: "ACTIVE" as const,
              cancelAtPeriodEnd: org.subscriptionCancelAtPeriodEnd,
              currentPeriodEnd:
                org.subscriptionCurrentPeriodEnd?.toISOString() ?? null,
              /** Zero or less once the date has passed. */
              daysLeft: periodEnd ? Math.ceil((periodEnd.getTime() - now) / DAY_MS) : null,
              /** False when we set the plan up by hand, so nothing is charged. */
              billed: org.razorpaySubscriptionId !== null,
              startedAt: currentSub?.createdAt.toISOString() ?? null,
              lastPaymentAt: currentSub?.payments[0]?.createdAt.toISOString() ?? null,
            }
          : sub === "pending"
            ? {
                status: "PENDING" as const,
                cancelAtPeriodEnd: false,
                currentPeriodEnd:
                  org.subscriptionCurrentPeriodEnd?.toISOString() ?? null,
              }
            : null;

      return {
        razorpayReady: proIntervals.length + businessIntervals.length > 0,
        availableIntervals: proIntervals,
        planIntervals: { pro: proIntervals, business: businessIntervals },
        seats: org.subscriptionSeats ?? null,
        interval: currentSub?.interval ?? null,
        canManageBilling: canManageOrganization(membership.role),
        organization: { id: org.id, slug: org.slug, name: org.name },
        subscription,
        access,
        usage: { workflows, agents, agentRuns },
      };
    },
    {
      query: t.Object({
        orgSlug: t.Optional(t.String()),
      }),
    },
  )
  .post(
    "/cancel",
    async (ctx) => {
      const session = await getSession(ctx.request);
      if (!session?.userId) {
        ctx.set.status = 401;
        return { error: "Unauthorized" };
      }

      const keyId = process.env.RAZORPAY_KEY_ID;
      const keySecret = process.env.RAZORPAY_KEY_SECRET;
      if (!keyId || !keySecret) {
        ctx.set.status = 503;
        return { error: "Razorpay is not configured." };
      }

      const orgSlug =
        typeof ctx.body.orgSlug === "string" ? ctx.body.orgSlug.trim() : "";
      if (!orgSlug) {
        ctx.set.status = 400;
        return { error: "Organization is required." };
      }

      const org = await prisma.organization.findUnique({
        where: { slug: orgSlug },
        select: {
          id: true,
          razorpaySubscriptionId: true,
          subscriptionStatus: true,
          subscriptionCancelAtPeriodEnd: true,
          subscriptionCurrentPeriodEnd: true,
        },
      });
      if (!org) {
        ctx.set.status = 404;
        return { error: "Organization not found." };
      }

      const membership = await requireOrgAdmin(org.id, session.userId);
      if (!membership) {
        ctx.set.status = 403;
        return { error: "Forbidden" };
      }

      if (!org.razorpaySubscriptionId) {
        ctx.set.status = 404;
        return { error: "No active subscription found." };
      }

      if (org.subscriptionStatus !== "active") {
        ctx.set.status = 400;
        return { error: "Subscription is not active." };
      }

      const providerSubscriptionId = org.razorpaySubscriptionId;

      if (org.subscriptionCancelAtPeriodEnd) {
        return {
          ok: true,
          cancelAtPeriodEnd: true,
          currentPeriodEnd:
            org.subscriptionCurrentPeriodEnd?.toISOString() ?? null,
        };
      }

      try {
        const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
        const subscription = (await razorpay.subscriptions.cancel(
          providerSubscriptionId,
          false,
        )) as { current_end?: number };
        const currentPeriodEnd =
          typeof subscription.current_end === "number"
            ? new Date(subscription.current_end * 1000)
            : org.subscriptionCurrentPeriodEnd;

        await prisma.$transaction(async (tx) => {
          await tx.organization.update({
            where: { id: org.id },
            data: {
              subscriptionCancelAtPeriodEnd: true,
              subscriptionCurrentPeriodEnd: currentPeriodEnd,
            },
          });
          await tx.billingSubscription.updateMany({
            where: {
              organizationId: org.id,
              providerSubscriptionId,
            },
            data: {
              cancelAtPeriodEnd: true,
              currentPeriodEnd,
            },
          });
        });

        return {
          ok: true,
          cancelAtPeriodEnd: true,
          currentPeriodEnd: currentPeriodEnd?.toISOString() ?? null,
        };
      } catch (error) {
        console.error("[org-billing.cancel] failed", { error, orgSlug });
        ctx.set.status = 502;
        return { error: "Could not cancel subscription." };
      }
    },
    {
      body: t.Object({
        orgSlug: t.Optional(t.String()),
      }),
    },
  )
  .post(
    "/checkout/dismiss",
    async (ctx) => {
      const session = await getSession(ctx.request);
      if (!session?.userId) {
        ctx.set.status = 401;
        return { error: "Unauthorized" };
      }

      const orgSlug =
        typeof ctx.body.orgSlug === "string" ? ctx.body.orgSlug.trim() : "";
      const subscriptionId =
        typeof ctx.body.subscriptionId === "string"
          ? ctx.body.subscriptionId.trim()
          : "";

      if (!orgSlug) {
        ctx.set.status = 400;
        return { error: "Organization is required." };
      }

      const org = await prisma.organization.findUnique({
        where: { slug: orgSlug },
        select: { id: true, subscriptionStatus: true },
      });
      if (!org) {
        ctx.set.status = 404;
        return { error: "Organization not found." };
      }

      const membership = await requireOrgAdmin(org.id, session.userId);
      if (!membership) {
        ctx.set.status = 403;
        return { error: "Forbidden" };
      }

      await prisma.orgBillingCheckoutAttempt.deleteMany({
        where: {
          organizationId: org.id,
          ...(subscriptionId ? { providerSubscriptionId: subscriptionId } : {}),
        },
      });

      if (org.subscriptionStatus !== "active") {
        await prisma.organization.updateMany({
          where: {
            id: org.id,
            subscriptionStatus: { not: "active" },
            ...(subscriptionId
              ? { razorpaySubscriptionId: subscriptionId }
              : {}),
          },
          data: {
            razorpaySubscriptionId: null,
            subscriptionStatus: "none",
          },
        });
      }

      return { ok: true };
    },
    {
      body: t.Object({
        orgSlug: t.Optional(t.String()),
        subscriptionId: t.Optional(t.String()),
      }),
    },
  )
  .post(
    "/confirm",
    async (ctx) => {
      const session = await getSession(ctx.request);
      if (!session?.userId) {
        ctx.set.status = 401;
        return { error: "Unauthorized" };
      }

      const keyId = process.env.RAZORPAY_KEY_ID;
      const keySecret = process.env.RAZORPAY_KEY_SECRET;
      if (!keyId || !keySecret) {
        ctx.set.status = 503;
        return { error: "Razorpay is not configured." };
      }

      const orgSlug =
        typeof ctx.body.orgSlug === "string" ? ctx.body.orgSlug.trim() : "";
      const paymentId =
        typeof ctx.body.razorpay_payment_id === "string"
          ? ctx.body.razorpay_payment_id.trim()
          : "";
      const subscriptionId =
        typeof ctx.body.razorpay_subscription_id === "string"
          ? ctx.body.razorpay_subscription_id.trim()
          : "";
      const signature =
        typeof ctx.body.razorpay_signature === "string"
          ? ctx.body.razorpay_signature.trim()
          : "";

      if (!orgSlug || !paymentId || !subscriptionId || !signature) {
        ctx.set.status = 400;
        return { error: "Missing payment verification fields." };
      }

      if (
        !verifySubscriptionPaymentSignature(
          paymentId,
          subscriptionId,
          signature,
          keySecret,
        )
      ) {
        ctx.set.status = 401;
        return { error: "Invalid payment signature." };
      }

      const org = await prisma.organization.findUnique({
        where: { slug: orgSlug },
        select: { id: true, razorpaySubscriptionId: true },
      });
      if (!org) {
        ctx.set.status = 404;
        return { error: "Organization not found." };
      }

      const membership = await requireOrgAdmin(org.id, session.userId);
      if (!membership) {
        ctx.set.status = 403;
        return { error: "Forbidden" };
      }

      if (org.razorpaySubscriptionId !== subscriptionId) {
        ctx.set.status = 400;
        return { error: "Subscription does not match the current checkout." };
      }

      const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });

      let currentPeriodEnd: Date | null = null;
      let providerPlanId: string;
      let interval;
      try {
        const subscription = (await razorpay.subscriptions.fetch(
          subscriptionId,
        )) as {
          status?: string;
          notes?: Record<string, string | undefined>;
          plan_id?: string;
          current_end?: number;
        };
        const subscriptionStatus = (subscription.status ?? "").toLowerCase();

        if (
          subscription.notes?.organizationId !== org.id &&
          subscription.notes?.orgSlug !== orgSlug
        ) {
          ctx.set.status = 403;
          return {
            error: "Subscription does not belong to this organization.",
          };
        }

        if (subscriptionStatus !== "active") {
          ctx.set.status = 409;
          return { error: "Subscription payment is not active yet." };
        }

        providerPlanId = subscription.plan_id ?? "";
        interval = getIntervalForPlanId(providerPlanId);
        if (!interval) {
          ctx.set.status = 403;
          return {
            error: "Subscription is not linked to a configured hiring plan.",
          };
        }

        const payment = (await razorpay.payments.fetch(paymentId)) as {
          status?: string;
        };
        if ((payment.status ?? "").toLowerCase() !== "captured") {
          ctx.set.status = 409;
          return { error: "Payment has not been captured." };
        }

        currentPeriodEnd =
          typeof subscription.current_end === "number"
            ? new Date(subscription.current_end * 1000)
            : null;
      } catch (error) {
        console.error("[org-billing.confirm] subscription fetch failed", {
          error,
          userId: session.userId,
          organizationId: org.id,
          subscriptionId,
        });
        ctx.set.status = 502;
        return { error: "Could not verify subscription status." };
      }

      await prisma.$transaction(async (tx) => {
        const billingSubscription = await tx.billingSubscription.upsert({
          where: { providerSubscriptionId: subscriptionId },
          create: {
            userId: session.userId,
            organizationId: org.id,
            providerSubscriptionId: subscriptionId,
            providerPlanId,
            interval,
            status: "active",
            currentPeriodEnd,
          },
          update: {
            organizationId: org.id,
            providerPlanId,
            interval,
            status: "active",
            currentPeriodEnd,
          },
        });
        if (
          billingSubscription.organizationId &&
          billingSubscription.organizationId !== org.id
        ) {
          throw new Error("Subscription ownership mismatch.");
        }

        await tx.billingPayment.upsert({
          where: { providerPaymentId: paymentId },
          create: {
            providerPaymentId: paymentId,
            userId: session.userId,
            billingSubscriptionId: billingSubscription.id,
            providerSubscriptionId: subscriptionId,
            status: "captured",
          },
          update: { status: "captured" },
        });
        await tx.organization.update({
          where: { id: org.id },
          data: {
            subscriptionStatus: "active",
            razorpaySubscriptionId: subscriptionId,
            subscriptionCancelAtPeriodEnd: false,
            subscriptionCurrentPeriodEnd: currentPeriodEnd,
          },
        });
        await tx.orgBillingCheckoutAttempt.deleteMany({
          where: {
            organizationId: org.id,
            providerSubscriptionId: subscriptionId,
          },
        });
      });

      return { ok: true, status: "active" };
    },
    {
      body: t.Object({
        orgSlug: t.Optional(t.String()),
        razorpay_payment_id: t.Optional(t.String()),
        razorpay_subscription_id: t.Optional(t.String()),
        razorpay_signature: t.Optional(t.String()),
      }),
    },
  )
  .post(
    "/seats",
    async (ctx) => {
      const session = await getSession(ctx.request);
      if (!session?.userId) {
        ctx.set.status = 401;
        return { error: "Unauthorized" };
      }
      const rateLimitResponse = await enforceCheckoutRateLimit(session.userId);
      if (rateLimitResponse) return rateLimitResponse;

      const orgSlug =
        typeof ctx.body.orgSlug === "string" ? ctx.body.orgSlug.trim() : "";
      const requestedSeats = ctx.body.seats;
      if (!orgSlug) {
        ctx.set.status = 400;
        return { error: "Organization is required." };
      }

      const org = await prisma.organization.findUnique({
        where: { slug: orgSlug },
        select: { ...ORG_BILLING_SELECT, razorpaySubscriptionId: true },
      });
      if (!org) {
        ctx.set.status = 404;
        return { error: "Organization not found." };
      }
      const membership = await requireOrgAdmin(org.id, session.userId);
      if (!membership) {
        ctx.set.status = 403;
        return { error: "Forbidden" };
      }

      const tier = orgPlanTier(org);
      const plan = parsePaidHiringPlan(tier);
      if (!plan || !org.razorpaySubscriptionId) {
        ctx.set.status = 409;
        return {
          error: "Seats can be changed on an active Pro or Business plan.",
        };
      }
      if (org.subscriptionCancelAtPeriodEnd) {
        ctx.set.status = 409;
        return {
          error: "This plan is set to cancel. Resume it before changing seats.",
        };
      }

      const seats = normalizeSeats(plan, requestedSeats);
      const current = org.subscriptionSeats ?? minSeatsFor(plan);
      if (seats === current) {
        return { seats, unchanged: true };
      }
      const holders = await countSeatHolders(org.id);
      const used = seatsUsed(holders.activeMembers, holders.pendingInvites);
      if (seats < used) {
        ctx.set.status = 400;
        return {
          error: `${used} seats are in use (members and pending invites). Remove a member or revoke an invite first.`,
          seatsUsed: used,
        };
      }

      if (!areRazorpayKeysConfigured()) {
        ctx.set.status = 503;
        return { error: "Billing is not configured." };
      }
      const razorpay = new Razorpay({
        key_id: process.env.RAZORPAY_KEY_ID!,
        key_secret: process.env.RAZORPAY_KEY_SECRET!,
      });
      const increasing = seats > current;
      try {
        await razorpay.subscriptions.update(org.razorpaySubscriptionId, {
          quantity: seats,
          schedule_change_at: increasing ? "now" : "cycle_end",
        });
      } catch (error) {
        const failure = error as {
          error?: { description?: string };
          message?: string;
        };
        console.error("[org-billing.seats] update failed", { orgSlug, seats });
        ctx.set.status = 502;
        return {
          error:
            failure.error?.description ||
            failure.message ||
            "Could not update seats with the payment provider.",
        };
      }

      await prisma.organization.update({
        where: { id: org.id },
        data: { subscriptionSeats: seats },
      });

      return {
        seats,
        effective: increasing ? "now" : "cycle_end",
      };
    },
    {
      body: t.Object({
        orgSlug: t.Optional(t.String()),
        seats: t.Optional(t.Unknown()),
      }),
    },
  )
  .post(
    "/checkout",
    async (ctx) => {
      const session = await getSession(ctx.request);
      if (!session?.userId) {
        ctx.set.status = 401;
        return { error: "Unauthorized" };
      }

      const rateLimitResponse = await enforceCheckoutRateLimit(session.userId);
      if (rateLimitResponse) return rateLimitResponse;

      const keyId = process.env.RAZORPAY_KEY_ID;
      const keySecret = process.env.RAZORPAY_KEY_SECRET;

      const orgSlug =
        typeof ctx.body.orgSlug === "string" ? ctx.body.orgSlug.trim() : "";
      const requestedInterval = ctx.body.interval ?? "monthly";
      const requestedPlan = ctx.body.plan ?? "pro";
      const requestedSeats = ctx.body.seats;

      if (!orgSlug) {
        ctx.set.status = 400;
        return { error: "Organization is required." };
      }

      const interval = parseBillingInterval(requestedInterval);
      if (!interval) {
        ctx.set.status = 400;
        return { error: "Invalid billing interval." };
      }

      const plan = parsePaidHiringPlan(requestedPlan);
      if (!plan) {
        ctx.set.status = 400;
        return { error: "Invalid plan." };
      }
      const seats = normalizeSeats(plan, requestedSeats);

      if (!isOrgSeatCheckoutReady(plan, interval)) {
        ctx.set.status = 503;
        return {
          error:
            "Hiring billing is not fully configured for this plan and interval (missing key, webhook secret, or Razorpay plan).",
        };
      }

      const org = await prisma.organization.findUnique({
        where: { slug: orgSlug },
        select: {
          id: true,
          slug: true,
          subscriptionStatus: true,
          subscriptionCancelAtPeriodEnd: true,
          subscriptionCurrentPeriodEnd: true,
          subscriptionPlan: true,
          subscriptionSeats: true,
        },
      });
      if (!org) {
        ctx.set.status = 404;
        return { error: "Organization not found." };
      }

      const membership = await requireOrgAdmin(org.id, session.userId);
      if (!membership) {
        ctx.set.status = 403;
        return { error: "Forbidden" };
      }

      const holders = await countSeatHolders(org.id);
      const used = seatsUsed(holders.activeMembers, holders.pendingInvites);
      if (seats < used) {
        ctx.set.status = 400;
        return {
          error: `Your team already uses ${used} seat${used === 1 ? "" : "s"} (members and pending invites). Choose at least ${Math.max(used, minSeatsFor(plan))} seats.`,
          seatsUsed: used,
        };
      }

      const planId = getOrgSeatPlanId(plan, interval)!;
      let claimedAttemptId: string | null = null;
      let createdProviderSubscriptionId: string | null = null;

      try {
        const retainedAccessExpired =
          org.subscriptionStatus === "active" &&
          org.subscriptionCancelAtPeriodEnd &&
          org.subscriptionCurrentPeriodEnd !== null &&
          org.subscriptionCurrentPeriodEnd.getTime() <= Date.now();
        if (retainedAccessExpired) {
          await prisma.organization.update({
            where: { id: org.id },
            data: {
              subscriptionStatus: "none",
              razorpaySubscriptionId: null,
              subscriptionCancelAtPeriodEnd: false,
              subscriptionCurrentPeriodEnd: null,
            },
          });
        } else if (org.subscriptionStatus === "active") {
          ctx.set.status = 409;
          return {
            error:
              "A hiring plan is already active. Change seats from Billing instead.",
          };
        }
        if (org.subscriptionStatus === "pending") {
          ctx.set.status = 409;
          return {
            error:
              "This workspace has a payment pending. Complete or recover that payment before starting another checkout.",
          };
        }

        const user = await prisma.user.findUnique({
          where: { id: session.userId },
          select: { email: true },
        });
        if (!user) {
          ctx.set.status = 404;
          return { error: "User not found." };
        }

        const razorpay = new Razorpay({
          key_id: keyId!,
          key_secret: keySecret!,
        });

        const existingAttempt =
          await prisma.orgBillingCheckoutAttempt.findUnique({
            where: { organizationId: org.id },
          });
        if (existingAttempt?.providerSubscriptionId) {
          if (
            existingAttempt.interval !== interval ||
            (existingAttempt.plan ?? "pro") !== plan ||
            (existingAttempt.seats ?? 1) !== seats
          ) {
            ctx.set.status = 409;
            return {
              error: `A ${existingAttempt.plan ?? "pro"} ${existingAttempt.interval} checkout for ${existingAttempt.seats ?? 1} seat(s) is already open. Dismiss it before changing plan, seats or interval.`,
              existingInterval: existingAttempt.interval,
            };
          }
          return {
            keyId,
            subscriptionId: existingAttempt.providerSubscriptionId,
            email: user.email,
            interval: existingAttempt.interval,
            orgSlug: org.slug,
            reused: true,
          };
        }
        if (existingAttempt) {
          const released = await prisma.orgBillingCheckoutAttempt.deleteMany({
            where: {
              id: existingAttempt.id,
              providerSubscriptionId: null,
              status: "creating",
              updatedAt: { lt: new Date(Date.now() - 2 * 60 * 1000) },
            },
          });
          if (released.count === 0) {
            ctx.set.status = 409;
            return {
              error: "Checkout is already being created. Please try again.",
            };
          }
        }

        const providerPlan = (await razorpay.plans.fetch(planId)) as {
          period?: string;
          interval?: number;
          item?: { amount?: number; currency?: string };
        };
        const expectedPlan = getExpectedOrgSeatPlanDefinition(plan, interval);
        if (
          providerPlan.period !== expectedPlan.period ||
          providerPlan.interval !== expectedPlan.interval ||
          providerPlan.item?.amount !== expectedPlan.amount ||
          providerPlan.item?.currency !== expectedPlan.currency
        ) {
          ctx.set.status = 503;
          return {
            error:
              "Configured Razorpay plan does not match the advertised per-seat price or billing interval.",
          };
        }

        let checkoutAttempt;
        try {
          checkoutAttempt = await prisma.orgBillingCheckoutAttempt.create({
            data: {
              organizationId: org.id,
              userId: session.userId,
              providerPlanId: planId,
              interval,
              plan,
              seats,
              status: "creating",
            },
          });
          claimedAttemptId = checkoutAttempt.id;
        } catch {
          const concurrent = await prisma.orgBillingCheckoutAttempt.findUnique({
            where: { organizationId: org.id },
          });
          if (concurrent?.providerSubscriptionId) {
            return {
              keyId,
              subscriptionId: concurrent.providerSubscriptionId,
              email: user.email,
              interval: concurrent.interval,
              orgSlug: org.slug,
              reused: true,
            };
          }
          ctx.set.status = 409;
          return {
            error: "Checkout is already being created. Please try again.",
          };
        }

        const subscription = await razorpay.subscriptions.create({
          plan_id: planId,
          quantity: seats,
          customer_notify: 1,
          total_count: getSubscriptionTotalCount(interval),
          notes: {
            userId: session.userId,
            organizationId: org.id,
            orgSlug: org.slug,
            plan,
            seats: String(seats),
            interval,
          },
        });
        createdProviderSubscriptionId = subscription.id;

        const claimed = await prisma.$transaction(async (tx) => {
          const updated = await tx.organization.updateMany({
            where: {
              id: org.id,
              subscriptionStatus: { not: "active" },
            },
            data: {
              subscriptionStatus: "none",
              razorpaySubscriptionId: subscription.id,
              subscriptionCancelAtPeriodEnd: false,
              subscriptionCurrentPeriodEnd: null,
              subscriptionPlan: plan,
              subscriptionSeats: seats,
            },
          });
          if (updated.count === 0) return false;

          await tx.billingSubscription.create({
            data: {
              userId: session.userId,
              organizationId: org.id,
              providerSubscriptionId: subscription.id,
              providerPlanId: planId,
              interval,
              status: "created",
            },
          });
          await tx.orgBillingCheckoutAttempt.update({
            where: { id: checkoutAttempt.id },
            data: {
              providerSubscriptionId: subscription.id,
              status: "open",
            },
          });
          return true;
        });

        if (!claimed) {
          try {
            await razorpay.subscriptions.cancel(subscription.id, false);
          } catch {
            // ignore
          }
          await prisma.orgBillingCheckoutAttempt.deleteMany({
            where: { id: checkoutAttempt.id },
          });
          ctx.set.status = 409;
          return {
            error:
              "A hiring plan is already active. Change seats from Billing instead.",
          };
        }

        return {
          keyId,
          subscriptionId: subscription.id,
          email: user.email,
          interval,
          plan,
          seats,
          orgSlug: org.slug,
        };
      } catch (error) {
        if (createdProviderSubscriptionId) {
          try {
            const razorpay = new Razorpay({
              key_id: keyId!,
              key_secret: keySecret!,
            });
            await razorpay.subscriptions.cancel(
              createdProviderSubscriptionId,
              false,
            );
          } catch {
            // ignore
          }
        }
        if (claimedAttemptId) {
          await prisma.orgBillingCheckoutAttempt
            .deleteMany({ where: { id: claimedAttemptId } })
            .catch(() => undefined);
        }
        const checkoutError = getCheckoutError(error);
        console.error("[org-billing.checkout] failed", {
          status: checkoutError.status,
          message: checkoutError.message,
          userId: session.userId,
          orgSlug,
          interval,
        });
        ctx.set.status = checkoutError.status;
        return {
          error: checkoutError.message,
          code: checkoutError.code,
          reason: checkoutError.reason,
          field: checkoutError.field,
        };
      }
    },
    {
      body: t.Object({
        orgSlug: t.Optional(t.String()),
        interval: t.Optional(t.Unknown()),
        plan: t.Optional(t.Unknown()),
        seats: t.Optional(t.Unknown()),
      }),
    },
  );
