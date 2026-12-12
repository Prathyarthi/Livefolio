import { createHmac, timingSafeEqual } from "crypto";
import Elysia, { t } from "elysia";
import Razorpay from "razorpay";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { resolveAccessForUser } from "@/lib/entitlements";
import {
  getAvailableBillingIntervals,
  getRazorpayPlanId,
  isAnyBillingReady,
  isIntervalCheckoutReady,
  parseBillingInterval,
} from "@/lib/billing";
import { reconcileUserBilling } from "@/lib/billing-reconciliation";
import {
  getExpectedPlanDefinition,
  getIntervalForPlanId,
  getSubscriptionTotalCount,
  isTerminalProviderStatus,
  legacyStatusForProvider,
  parseProviderSubscriptionStatus,
} from "@/lib/billing-lifecycle";
import { enforceCheckoutRateLimit } from "@/lib/billing-rate-limit";

type RazorpayFailure = {
  statusCode?: number;
  message?: string;
  error?: {
    code?: string;
    description?: string;
    reason?: string;
    field?: string;
  };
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

export const billing = new Elysia({ prefix: "/billing" })
  .onError(({ code, error, request, set }) => {
    if (code === "PARSE") {
      set.status = 400;
      return { error: "Invalid JSON payload." };
    }
    if (code === "VALIDATION" || code === "NOT_FOUND") return;
    console.error(
      `[billing] ${request.method} ${new URL(request.url).pathname} failed`,
      error,
    );
    set.status = 500;
    return { error: "Something went wrong. Please try again." };
  })
  .get("/me", async (ctx) => {
    const session = await getSession(ctx.request);
    if (!session?.userId) {
      ctx.set.status = 401;
      return { error: "Unauthorized" };
    }

    try {
      await reconcileUserBilling(session.userId);
    } catch (error) {
      console.error("[billing.me] reconciliation failed", {
        error,
        userId: session.userId,
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
    });
    if (!user) {
      ctx.set.status = 404;
      return { error: "User not found" };
    }

    const paymentsReady = isAnyBillingReady();
    const availableIntervals = getAvailableBillingIntervals();
    const access = resolveAccessForUser(user);

    const sub = String(
      (user as { subscriptionStatus?: string | null }).subscriptionStatus ?? "",
    ).toLowerCase();
    const cancellation = user as typeof user & {
      subscriptionCancelAtPeriodEnd?: boolean;
      subscriptionCurrentPeriodEnd?: Date | null;
    };
    const subscription =
      sub === "active"
        ? {
            status: "ACTIVE" as const,
            cancelAtPeriodEnd:
              cancellation.subscriptionCancelAtPeriodEnd ?? false,
            currentPeriodEnd:
              cancellation.subscriptionCurrentPeriodEnd?.toISOString() ?? null,
          }
        : sub === "pending"
          ? {
              status: "PENDING" as const,
              cancelAtPeriodEnd: false,
              currentPeriodEnd:
                cancellation.subscriptionCurrentPeriodEnd?.toISOString() ??
                null,
            }
          : null;

    return {
      razorpayReady: paymentsReady,
      availableIntervals,
      subscription,
      access,
    };
  })
  .post("/cancel", async (ctx) => {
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

    try {
      const user = await prisma.user.findUnique({
        where: { id: session.userId },
        select: {
          razorpaySubscriptionId: true,
          subscriptionStatus: true,
          subscriptionCancelAtPeriodEnd: true,
          subscriptionCurrentPeriodEnd: true,
        },
      });

      if (!user?.razorpaySubscriptionId) {
        ctx.set.status = 404;
        return { error: "No active subscription found." };
      }

      if (user.subscriptionStatus !== "active") {
        ctx.set.status = 400;
        return { error: "Subscription is not active." };
      }
      const providerSubscriptionId = user.razorpaySubscriptionId;

      if (user.subscriptionCancelAtPeriodEnd) {
        return {
          ok: true,
          cancelAtPeriodEnd: true,
          currentPeriodEnd:
            user.subscriptionCurrentPeriodEnd?.toISOString() ?? null,
        };
      }

      const razorpay = new Razorpay({
        key_id: keyId,
        key_secret: keySecret,
      });

      const subscription = (await razorpay.subscriptions.cancel(
        providerSubscriptionId,
        false,
      )) as { current_end?: number };
      const currentPeriodEnd =
        typeof subscription.current_end === "number"
          ? new Date(subscription.current_end * 1000)
          : user.subscriptionCurrentPeriodEnd;

      await prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: session.userId },
          data: {
            subscriptionCancelAtPeriodEnd: true,
            subscriptionCurrentPeriodEnd: currentPeriodEnd,
          },
        });
        await tx.billingSubscription.updateMany({
          where: {
            userId: session.userId,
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
      console.error("[billing.cancel] failed", {
        error,
        userId: session.userId,
      });

      ctx.set.status = 500;
      return { error: "Failed to cancel subscription. Please try again." };
    }
  })
  .post(
    "/checkout/dismiss",
    async (ctx) => {
      const session = await getSession(ctx.request);
      if (!session?.userId) {
        ctx.set.status = 401;
        return { error: "Unauthorized" };
      }

      const subscriptionId =
        typeof ctx.body.subscriptionId === "string"
          ? ctx.body.subscriptionId.trim()
          : "";
      if (!subscriptionId) {
        ctx.set.status = 400;
        return { error: "Missing subscription ID." };
      }

      const attempt = await prisma.billingCheckoutAttempt.findFirst({
        where: {
          userId: session.userId,
          providerSubscriptionId: subscriptionId,
        },
      });
      if (!attempt) {
        return { ok: true, ignored: true };
      }

      const keyId = process.env.RAZORPAY_KEY_ID;
      const keySecret = process.env.RAZORPAY_KEY_SECRET;
      if (!keyId || !keySecret) {
        ctx.set.status = 503;
        return { error: "Razorpay is not configured." };
      }

      const razorpay = new Razorpay({
        key_id: keyId,
        key_secret: keySecret,
      });

      try {
        const providerSubscription = (await razorpay.subscriptions.fetch(
          subscriptionId,
        )) as { status?: string };
        const providerStatus = parseProviderSubscriptionStatus(
          providerSubscription.status,
        );
        if (!providerStatus) {
          ctx.set.status = 409;
          return { error: "Unknown subscription status." };
        }

        if (providerStatus === "created") {
          await razorpay.subscriptions.cancel(subscriptionId, false);
        }

        const terminal =
          providerStatus === "created" ||
          isTerminalProviderStatus(providerStatus);
        await prisma.$transaction(async (tx) => {
          await tx.billingCheckoutAttempt.deleteMany({
            where: {
              userId: session.userId,
              providerSubscriptionId: subscriptionId,
            },
          });
          await tx.billingSubscription.updateMany({
            where: {
              userId: session.userId,
              providerSubscriptionId: subscriptionId,
            },
            data: {
              status:
                providerStatus === "created" ? "cancelled" : providerStatus,
            },
          });

          if (terminal) {
            await tx.user.updateMany({
              where: {
                id: session.userId,
                razorpaySubscriptionId: subscriptionId,
                subscriptionStatus: { not: "active" },
              },
              data: {
                subscriptionStatus: "none",
                razorpaySubscriptionId: null,
              },
            });
          } else {
            await tx.user.updateMany({
              where: {
                id: session.userId,
                razorpaySubscriptionId: subscriptionId,
              },
              data: {
                subscriptionStatus: legacyStatusForProvider(providerStatus),
              },
            });
          }
        });

        return { ok: true, status: providerStatus };
      } catch (error) {
        console.error("[billing.checkout.dismiss] failed", {
          error,
          userId: session.userId,
          subscriptionId,
        });
        ctx.set.status = 502;
        return {
          error: "Could not close checkout safely. Please refresh billing.",
        };
      }
    },
    {
      body: t.Object({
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

      if (!paymentId || !subscriptionId || !signature) {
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

      const user = await prisma.user.findUnique({
        where: { id: session.userId },
        select: {
          id: true,
          razorpaySubscriptionId: true,
        },
      });

      if (!user) {
        ctx.set.status = 404;
        return { error: "User not found" };
      }

      if (user.razorpaySubscriptionId !== subscriptionId) {
        ctx.set.status = 400;
        return { error: "Subscription does not match the current checkout." };
      }

      const razorpay = new Razorpay({
        key_id: keyId,
        key_secret: keySecret,
      });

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

        const noteUserId = subscription.notes?.userId;
        if (noteUserId !== session.userId) {
          ctx.set.status = 403;
          return { error: "Subscription does not belong to this account." };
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
            error: "Subscription is not linked to a configured Pro plan.",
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
        console.error("[billing.confirm] subscription fetch failed", {
          error,
          userId: session.userId,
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
            providerSubscriptionId: subscriptionId,
            providerPlanId,
            interval,
            status: "active",
            currentPeriodEnd,
          },
          update: {
            providerPlanId,
            interval,
            status: "active",
            currentPeriodEnd,
          },
        });
        if (billingSubscription.userId !== session.userId) {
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
        await tx.user.update({
          where: { id: session.userId },
          data: {
            subscriptionStatus: "active",
            razorpaySubscriptionId: subscriptionId,
            subscriptionCancelAtPeriodEnd: false,
            subscriptionCurrentPeriodEnd: currentPeriodEnd,
          },
        });
        await tx.billingCheckoutAttempt.deleteMany({
          where: {
            userId: session.userId,
            providerSubscriptionId: subscriptionId,
          },
        });
      });

      return { ok: true, status: "active" };
    },
    {
      body: t.Object({
        razorpay_payment_id: t.Optional(t.String()),
        razorpay_subscription_id: t.Optional(t.String()),
        razorpay_signature: t.Optional(t.String()),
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

      const requestedInterval = ctx.body?.interval ?? "monthly";
      const interval = parseBillingInterval(requestedInterval);
      if (!interval) {
        ctx.set.status = 400;
        return { error: "Invalid billing interval." };
      }

      if (!isIntervalCheckoutReady(interval)) {
        ctx.set.status = 503;
        return {
          error:
            "Razorpay is not fully configured for this billing interval (missing key, webhook secret, or plan).",
        };
      }

      const planId = getRazorpayPlanId(interval)!;
      let claimedAttemptId: string | null = null;
      let createdProviderSubscriptionId: string | null = null;

      try {
        const user = await prisma.user.findUnique({
          where: { id: session.userId },
          select: {
            subscriptionStatus: true,
            subscriptionCancelAtPeriodEnd: true,
            subscriptionCurrentPeriodEnd: true,
            email: true,
          },
        });
        if (!user) {
          ctx.set.status = 404;
          return { error: "User not found." };
        }
        const retainedAccessExpired =
          user.subscriptionStatus === "active" &&
          user.subscriptionCancelAtPeriodEnd &&
          user.subscriptionCurrentPeriodEnd !== null &&
          user.subscriptionCurrentPeriodEnd.getTime() <= Date.now();
        if (retainedAccessExpired) {
          await prisma.user.update({
            where: { id: session.userId },
            data: {
              subscriptionStatus: "none",
              razorpaySubscriptionId: null,
              subscriptionCancelAtPeriodEnd: false,
              subscriptionCurrentPeriodEnd: null,
            },
          });
        } else if (user.subscriptionStatus === "active") {
          ctx.set.status = 409;
          return { error: "Your Pro subscription is already active." };
        }
        if (user.subscriptionStatus === "pending") {
          ctx.set.status = 409;
          return {
            error:
              "Your existing subscription has a payment pending. Use Razorpay's payment recovery flow instead of creating another subscription.",
          };
        }

        const razorpay = new Razorpay({
          key_id: keyId!,
          key_secret: keySecret!,
        });

        const existingAttempt = await prisma.billingCheckoutAttempt.findUnique({
          where: { userId: session.userId },
        });
        if (existingAttempt?.providerSubscriptionId) {
          if (existingAttempt.interval !== interval) {
            ctx.set.status = 409;
            return {
              error: `A ${existingAttempt.interval} checkout is already open. Reopen and dismiss that checkout before changing intervals.`,
              existingInterval: existingAttempt.interval,
            };
          }
          return {
            keyId,
            subscriptionId: existingAttempt.providerSubscriptionId,
            email: user.email,
            interval: existingAttempt.interval,
            reused: true,
          };
        }
        if (existingAttempt) {
          const released = await prisma.billingCheckoutAttempt.deleteMany({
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
        const expectedPlan = getExpectedPlanDefinition(interval);
        if (
          providerPlan.period !== expectedPlan.period ||
          providerPlan.interval !== expectedPlan.interval ||
          providerPlan.item?.amount !== expectedPlan.amount ||
          providerPlan.item?.currency !== expectedPlan.currency
        ) {
          ctx.set.status = 503;
          return {
            error:
              "Configured Razorpay plan does not match the advertised price or billing interval.",
          };
        }

        let checkoutAttempt;
        try {
          checkoutAttempt = await prisma.billingCheckoutAttempt.create({
            data: {
              userId: session.userId,
              providerPlanId: planId,
              interval,
              status: "creating",
            },
          });
          claimedAttemptId = checkoutAttempt.id;
        } catch {
          const concurrentAttempt =
            await prisma.billingCheckoutAttempt.findUnique({
              where: { userId: session.userId },
            });
          if (concurrentAttempt?.providerSubscriptionId) {
            return {
              keyId,
              subscriptionId: concurrentAttempt.providerSubscriptionId,
              email: user.email,
              interval: concurrentAttempt.interval,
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
          customer_notify: 1,
          total_count: getSubscriptionTotalCount(interval),
          notes: {
            userId: session.userId,
            plan: "pro",
            interval,
          },
        });
        createdProviderSubscriptionId = subscription.id;

        const claimed = await prisma.$transaction(async (tx) => {
          const updated = await tx.user.updateMany({
            where: {
              id: session.userId,
              subscriptionStatus: { not: "active" },
            },
            data: {
              subscriptionStatus: "none",
              razorpaySubscriptionId: subscription.id,
              subscriptionCancelAtPeriodEnd: false,
              subscriptionCurrentPeriodEnd: null,
            },
          });
          if (updated.count === 0) return false;

          await tx.billingSubscription.create({
            data: {
              userId: session.userId,
              providerSubscriptionId: subscription.id,
              providerPlanId: planId,
              interval,
              status: "created",
            },
          });
          await tx.billingCheckoutAttempt.update({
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
            // The provider object is harmless without authorization; reconciliation
            // will also ignore it because it was never claimed by the user.
          }
          await prisma.billingCheckoutAttempt.deleteMany({
            where: { id: checkoutAttempt.id },
          });
          ctx.set.status = 409;
          return { error: "Your Pro subscription is already active." };
        }

        return {
          keyId,
          subscriptionId: subscription.id,
          email: user.email,
          interval,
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
            // Best effort compensation; the checkout was never returned to a user.
          }
        }
        if (claimedAttemptId) {
          await prisma.billingCheckoutAttempt
            .deleteMany({ where: { id: claimedAttemptId } })
            .catch(() => undefined);
        }
        const checkoutError = getCheckoutError(error);
        console.error("[billing.checkout] failed", {
          status: checkoutError.status,
          message: checkoutError.message,
          code: checkoutError.code,
          reason: checkoutError.reason,
          field: checkoutError.field,
          userId: session.userId,
          interval,
          hasKeyId: Boolean(keyId),
          hasKeySecret: Boolean(keySecret),
          hasPlanId: Boolean(planId),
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
      body: t.Optional(
        t.Object({
          interval: t.Optional(t.Unknown()),
        }),
      ),
    },
  );
