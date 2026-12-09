import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/app/api/auth/[...nextauth]/auth-options";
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

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  const email = session?.user?.email;

  if (!userId || !email) {
    return NextResponse.json(
      {
        error: redeemErrorMessage("unauthorized"),
        reason: "unauthorized",
      },
      { status: 401 },
    );
  }

  const limited = await enforceRedeemRateLimit({ request, userId });
  if (limited) return limited;

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    const failed = await recordFailedRedeemAttempt({ request, userId });
    if (failed) return failed;
    return NextResponse.json(
      {
        error: redeemErrorMessage("invalid_code"),
        reason: "invalid_code",
      },
      { status: 400 },
    );
  }

  const result = await redeemCodeForUser({
    userId,
    email,
    code: normalizeRedeemCode(parsed.data.code),
  });

  if (!result.ok) {
    const failed = await recordFailedRedeemAttempt({ request, userId });
    if (failed) return failed;

    const status =
      result.reason === "already_redeemed"
        ? 409
        : result.reason === "email_not_eligible"
          ? 403
          : 400;

    return NextResponse.json(
      { error: result.message, reason: result.reason },
      { status },
    );
  }

  return NextResponse.json({
    ok: true,
    complimentaryProUntil: result.complimentaryProUntil.toISOString(),
    keptExisting: result.keptExisting,
    durationMonths: result.durationMonths,
  });
}
