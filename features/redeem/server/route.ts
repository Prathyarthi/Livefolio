import Elysia from "elysia";
import { z } from "zod";
import { getSession } from "@/lib/session";
import {
  normalizeRedeemCode,
  redeemCodeForUser,
  redeemErrorMessage,
} from "@/lib/complimentary-pro";
import {
  enforceRedeemRateLimit,
  recordFailedRedeemAttempt,
} from "@/lib/redeem-rate-limit";

const bodySchema = z.object({
  code: z.string().trim().min(1).max(64),
});

export const redeem = new Elysia({ prefix: "/redeem" })
  .onError(({ code, error, request, set }) => {
    if (code === "PARSE") {
      set.status = 400;
      return { error: "Invalid JSON" };
    }
    if (code === "VALIDATION" || code === "NOT_FOUND") return;
    console.error(
      `[redeem] ${request.method} ${new URL(request.url).pathname} failed`,
      error,
    );
    set.status = 500;
    return { error: "Something went wrong. Please try again." };
  })
  .post("/", async (ctx) => {
    const session = await getSession(ctx.request);
    const userId = session?.userId;
    const email = session?.email;

    if (!userId || !email) {
      ctx.set.status = 401;
      return {
        error: redeemErrorMessage("unauthorized"),
        reason: "unauthorized",
      };
    }

    const limited = await enforceRedeemRateLimit({
      request: ctx.request,
      userId,
    });
    if (limited) return limited;

    const parsed = bodySchema.safeParse(ctx.body);
    if (!parsed.success) {
      const failed = await recordFailedRedeemAttempt({
        request: ctx.request,
        userId,
      });
      if (failed) return failed;
      ctx.set.status = 400;
      return {
        error: redeemErrorMessage("invalid_code"),
        reason: "invalid_code",
      };
    }

    const result = await redeemCodeForUser({
      userId,
      email,
      code: normalizeRedeemCode(parsed.data.code),
    });

    if (!result.ok) {
      const failed = await recordFailedRedeemAttempt({
        request: ctx.request,
        userId,
      });
      if (failed) return failed;

      const status =
        result.reason === "already_redeemed"
          ? 409
          : result.reason === "email_not_eligible"
            ? 403
            : 400;

      ctx.set.status = status;
      return { error: result.message, reason: result.reason };
    }

    return {
      ok: true,
      complimentaryProUntil: result.complimentaryProUntil.toISOString(),
      keptExisting: result.keptExisting,
      durationMonths: result.durationMonths,
    };
  });