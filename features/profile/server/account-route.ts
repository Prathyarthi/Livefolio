import Elysia from "elysia";
import Razorpay from "razorpay";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import {
  isTerminalProviderStatus,
  parseProviderSubscriptionStatus,
} from "@/lib/billing-lifecycle";

async function cancelProviderSubscription(userId: string) {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { razorpaySubscriptionId: true },
  });
  if (!user?.razorpaySubscriptionId) return;

  if (!keyId || !keySecret) {
    throw new Error("Razorpay is not configured.");
  }

  const razorpay = new Razorpay({
    key_id: keyId,
    key_secret: keySecret,
  });
  let providerSubscription: { status?: string };
  try {
    providerSubscription = (await razorpay.subscriptions.fetch(
      user.razorpaySubscriptionId,
    )) as { status?: string };
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode === 404) return;
    throw error;
  }
  const providerStatus = parseProviderSubscriptionStatus(
    providerSubscription.status,
  );

  if (!providerStatus || !isTerminalProviderStatus(providerStatus)) {
    try {
      await razorpay.subscriptions.cancel(user.razorpaySubscriptionId, false);
    } catch (error) {
      const current = (await razorpay.subscriptions.fetch(
        user.razorpaySubscriptionId,
      )) as { status?: string };
      const currentStatus = parseProviderSubscriptionStatus(current.status);
      if (!currentStatus || !isTerminalProviderStatus(currentStatus)) {
        throw error;
      }
    }
  }
}

export const account = new Elysia({ prefix: "/account" })
  .onError(({ code, error, request, set }) => {
    if (code === "VALIDATION" || code === "NOT_FOUND" || code === "PARSE") return;
    console.error(
      `[account] ${request.method} ${new URL(request.url).pathname} failed`,
      error,
    );
    set.status = 500;
    return { error: "Something went wrong. Please try again." };
  })
  .delete("/delete", async (ctx) => {
    const session = await getSession(ctx.request);
    if (!session?.userId) {
      ctx.set.status = 401;
      return { error: "Unauthorized" };
    }

    try {
      const user = await prisma.user.findUnique({
        where: { id: session.userId },
        select: { id: true },
      });

      if (!user) {
        ctx.set.status = 404;
        return { error: "Account not found." };
      }

      await cancelProviderSubscription(session.userId);

      await prisma.user.delete({
        where: { id: session.userId },
      });

      return { ok: true };
    } catch (error) {
      console.error("[account.delete] failed", {
        error,
        userId: session.userId,
      });

      ctx.set.status = 502;
      return {
        error:
          "Account deletion was stopped because billing could not be safely cancelled. Please try again or contact support.",
      };
    }
  });
