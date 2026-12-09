import type { Prisma, PrismaClient } from "@/db/generated/prisma/client";
import { prisma } from "@/lib/prisma";

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type ComplimentaryGrantOutcome =
  | "granted"
  | "kept_existing"
  | "pending_signup"
  | "invalid_email";

export type RedeemFailureReason =
  | "unauthorized"
  | "invalid_code"
  | "inactive"
  | "expired"
  | "already_redeemed"
  | "email_not_eligible"
  | "max_redemptions"
  | "rate_limited";

export type RedeemSuccess = {
  ok: true;
  complimentaryProUntil: Date;
  keptExisting: boolean;
  codeId: string;
  durationMonths: number;
};

export type RedeemFailure = {
  ok: false;
  reason: RedeemFailureReason;
  message: string;
};

export type RedeemResult = RedeemSuccess | RedeemFailure;

export type ManualGrantResultRow = {
  email: string;
  outcome: ComplimentaryGrantOutcome;
  complimentaryProUntil: string | null;
  grantId: string | null;
  message: string;
};

type Tx = Prisma.TransactionClient;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeRedeemCode(code: string): string {
  return code.trim().toUpperCase();
}

export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(normalizeEmail(email));
}

/** Calendar months from a base date (preserves time-of-day). */
export function addMonths(from: Date, months: number): Date {
  const result = new Date(from.getTime());
  const day = result.getUTCDate();
  result.setUTCMonth(result.getUTCMonth() + months);
  // Clamp month overflow (e.g. Jan 31 + 1 month).
  if (result.getUTCDate() < day) {
    result.setUTCDate(0);
  }
  return result;
}

export function laterDate(
  a: Date | null | undefined,
  b: Date,
): { until: Date; keptExisting: boolean } {
  if (!a || Number.isNaN(a.getTime())) {
    return { until: b, keptExisting: false };
  }
  if (a.getTime() >= b.getTime()) {
    return { until: a, keptExisting: true };
  }
  return { until: b, keptExisting: false };
}

export function resolveGrantUntil(params: {
  now?: Date;
  durationMonths?: number | null;
  endsAt?: Date | null;
}): Date {
  const now = params.now ?? new Date();
  if (params.endsAt) {
    return new Date(params.endsAt.getTime());
  }
  const months = params.durationMonths;
  if (months == null || !Number.isFinite(months) || months <= 0) {
    throw new Error("durationMonths or endsAt is required");
  }
  return addMonths(now, Math.floor(months));
}

export function redeemErrorMessage(reason: RedeemFailureReason): string {
  switch (reason) {
    case "unauthorized":
      return "Sign in with Google or GitHub to redeem a code.";
    case "invalid_code":
      return "Invalid code.";
    case "inactive":
      return "This code is no longer active.";
    case "expired":
      return "This code has expired.";
    case "already_redeemed":
      return "You have already redeemed this code.";
    case "email_not_eligible":
      return "Your email is not eligible for this code.";
    case "max_redemptions":
      return "This code has reached its redemption limit.";
    case "rate_limited":
      return "Too many failed attempts. Try again later.";
    default:
      return "Unable to redeem code.";
  }
}

export type RedeemCodeSnapshot = {
  id: string;
  durationMonths: number;
  maxRedemptions: number | null;
  expiresAt: Date | null;
  active: boolean;
};

/**
 * Pure eligibility checks for redeem codes (no DB). Used by the transactional
 * redeem path and unit tests.
 */
export function evaluateRedeemEligibility(input: {
  code: RedeemCodeSnapshot | null;
  alreadyRedeemed: boolean;
  redemptionCount: number;
  /** Null/empty = open to any signed-in email. */
  allowedEmails: string[] | null;
  userEmail: string;
  now?: Date;
}): RedeemFailure | { ok: true; candidateUntil: Date; code: RedeemCodeSnapshot } {
  const now = input.now ?? new Date();
  const email = normalizeEmail(input.userEmail);

  if (!input.code) {
    return {
      ok: false,
      reason: "invalid_code",
      message: redeemErrorMessage("invalid_code"),
    };
  }

  if (!input.code.active) {
    return {
      ok: false,
      reason: "inactive",
      message: redeemErrorMessage("inactive"),
    };
  }

  if (
    input.code.expiresAt &&
    input.code.expiresAt.getTime() <= now.getTime()
  ) {
    return {
      ok: false,
      reason: "expired",
      message: redeemErrorMessage("expired"),
    };
  }

  if (input.alreadyRedeemed) {
    return {
      ok: false,
      reason: "already_redeemed",
      message: redeemErrorMessage("already_redeemed"),
    };
  }

  const allowed = (input.allowedEmails ?? [])
    .map(normalizeEmail)
    .filter(Boolean);
  if (allowed.length > 0 && !allowed.includes(email)) {
    return {
      ok: false,
      reason: "email_not_eligible",
      message: redeemErrorMessage("email_not_eligible"),
    };
  }

  if (
    input.code.maxRedemptions != null &&
    input.redemptionCount >= input.code.maxRedemptions
  ) {
    return {
      ok: false,
      reason: "max_redemptions",
      message: redeemErrorMessage("max_redemptions"),
    };
  }

  return {
    ok: true,
    candidateUntil: addMonths(now, input.code.durationMonths),
    code: input.code,
  };
}

export function parseEmailList(raw: string): {
  emails: string[];
  invalid: string[];
} {
  const emails = new Set<string>();
  const invalid: string[] = [];

  for (const line of raw.split(/\r?\n/)) {
    const cells = line.split(/[,;\t]/).map((c) => c.trim().replace(/^"|"$/g, ""));
    for (const cell of cells) {
      if (!cell || cell.toLowerCase() === "email") continue;
      const normalized = normalizeEmail(cell);
      if (isValidEmail(normalized)) {
        emails.add(normalized);
      } else if (cell.includes("@")) {
        invalid.push(cell);
      }
    }
  }

  return { emails: [...emails], invalid };
}

async function setComplimentaryProUntilKeepingLater(
  tx: Tx,
  userId: string,
  candidateUntil: Date,
): Promise<{ until: Date; keptExisting: boolean }> {
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: { complimentaryProUntil: true },
  });
  if (!user) {
    throw new Error("User not found");
  }

  const { until, keptExisting } = laterDate(
    user.complimentaryProUntil,
    candidateUntil,
  );

  if (!keptExisting) {
    await tx.user.update({
      where: { id: userId },
      data: { complimentaryProUntil: until },
    });
  }

  return { until, keptExisting };
}

export async function redeemCodeForUser(params: {
  userId: string;
  email: string;
  code: string;
  now?: Date;
  db?: PrismaClient;
}): Promise<RedeemResult> {
  const db = params.db ?? prisma;
  const now = params.now ?? new Date();
  const code = normalizeRedeemCode(params.code);
  const email = normalizeEmail(params.email);

  if (!code) {
    return {
      ok: false,
      reason: "invalid_code",
      message: redeemErrorMessage("invalid_code"),
    };
  }

  try {
    return await db.$transaction(
      async (tx) => {
        const locked = await tx.$queryRaw<
          Array<{
            id: string;
            code: string;
            durationMonths: number;
            maxRedemptions: number | null;
            expiresAt: Date | null;
            active: boolean;
          }>
        >`
          SELECT "id", "code", "durationMonths", "maxRedemptions", "expiresAt", "active"
          FROM "redeem_codes"
          WHERE "code" = ${code}
          FOR UPDATE
        `;

        const redeemCode = locked[0] ?? null;

        const existingRedemption = redeemCode
          ? await tx.redemption.findUnique({
              where: {
                codeId_userId: {
                  codeId: redeemCode.id,
                  userId: params.userId,
                },
              },
              select: { id: true },
            })
          : null;

        const allowedEmails = redeemCode
          ? (
              await tx.redeemCodeAllowedEmail.findMany({
                where: { codeId: redeemCode.id },
                select: { email: true },
              })
            ).map((row) => row.email)
          : [];

        const redemptionCount = redeemCode
          ? await tx.redemption.count({ where: { codeId: redeemCode.id } })
          : 0;

        const eligibility = evaluateRedeemEligibility({
          code: redeemCode,
          alreadyRedeemed: Boolean(existingRedemption),
          redemptionCount,
          allowedEmails,
          userEmail: email,
          now,
        });

        if (!eligibility.ok) {
          return eligibility;
        }

        await tx.redemption.create({
          data: {
            codeId: eligibility.code.id,
            userId: params.userId,
            redeemedAt: now,
          },
        });

        const { until, keptExisting } =
          await setComplimentaryProUntilKeepingLater(
            tx,
            params.userId,
            eligibility.candidateUntil,
          );

        return {
          ok: true as const,
          complimentaryProUntil: until,
          keptExisting,
          codeId: eligibility.code.id,
          durationMonths: eligibility.code.durationMonths,
        };
      },
      { maxWait: 10_000, timeout: 20_000 },
    );
  } catch (error) {
    // Unique constraint race: treat as already redeemed.
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      return {
        ok: false,
        reason: "already_redeemed",
        message: redeemErrorMessage("already_redeemed"),
      };
    }
    throw error;
  }
}

export async function applyManualGrants(params: {
  emails: string[];
  durationMonths?: number | null;
  endsAt?: Date | null;
  grantedBy: string;
  note?: string | null;
  now?: Date;
  db?: PrismaClient;
}): Promise<ManualGrantResultRow[]> {
  const db = params.db ?? prisma;
  const now = params.now ?? new Date();
  const note = params.note?.trim() || null;
  const results: ManualGrantResultRow[] = [];

  let candidateUntil: Date;
  try {
    candidateUntil = resolveGrantUntil({
      now,
      durationMonths: params.durationMonths,
      endsAt: params.endsAt,
    });
  } catch {
    return params.emails.map((email) => ({
      email,
      outcome: "invalid_email" as const,
      complimentaryProUntil: null,
      grantId: null,
      message: "Provide a positive duration in months or an end date.",
    }));
  }

  if (params.endsAt && candidateUntil.getTime() <= now.getTime()) {
    return params.emails.map((email) => ({
      email: normalizeEmail(email),
      outcome: "invalid_email" as const,
      complimentaryProUntil: null,
      grantId: null,
      message: "End date must be in the future.",
    }));
  }

  for (const raw of params.emails) {
    const email = normalizeEmail(raw);
    if (!isValidEmail(email)) {
      results.push({
        email: raw.trim() || email,
        outcome: "invalid_email",
        complimentaryProUntil: null,
        grantId: null,
        message: "Invalid email.",
      });
      continue;
    }

    const row = await db.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { email },
        select: { id: true, complimentaryProUntil: true },
      });

      if (!user) {
        const grant = await tx.manualGrant.create({
          data: {
            email,
            durationMonths: params.endsAt ? null : params.durationMonths ?? null,
            endsAt: params.endsAt ?? null,
            grantedBy: params.grantedBy,
            grantedAt: now,
            appliedAt: null,
            note,
            resultingUntil: null,
          },
        });
        return {
          email,
          outcome: "pending_signup" as const,
          complimentaryProUntil: null,
          grantId: grant.id,
          message: "No account yet — grant will apply on signup.",
        };
      }

      const { until, keptExisting } = laterDate(
        user.complimentaryProUntil,
        candidateUntil,
      );

      if (!keptExisting) {
        await tx.user.update({
          where: { id: user.id },
          data: { complimentaryProUntil: until },
        });
      }

      const grant = await tx.manualGrant.create({
        data: {
          email,
          durationMonths: params.endsAt ? null : params.durationMonths ?? null,
          endsAt: params.endsAt ?? null,
          grantedBy: params.grantedBy,
          grantedAt: now,
          appliedAt: now,
          note,
          resultingUntil: until,
        },
      });

      return {
        email,
        outcome: keptExisting
          ? ("kept_existing" as const)
          : ("granted" as const),
        complimentaryProUntil: until.toISOString(),
        grantId: grant.id,
        message: keptExisting
          ? "Kept existing later Pro end date."
          : "Complimentary Pro granted.",
      };
    });

    results.push(row);
  }

  return results;
}

/**
 * Apply any pending manual grants for a newly created (or returning) user email.
 * Never shortens an existing complimentaryProUntil.
 */
export async function applyPendingManualGrantsForUser(params: {
  userId: string;
  email: string;
  now?: Date;
  db?: PrismaClient;
}): Promise<Date | null> {
  const db = params.db ?? prisma;
  const now = params.now ?? new Date();
  const email = normalizeEmail(params.email);

  return db.$transaction(async (tx) => {
    const pending = await tx.manualGrant.findMany({
      where: { email, appliedAt: null },
      orderBy: { grantedAt: "asc" },
    });
    if (pending.length === 0) return null;

    const user = await tx.user.findUnique({
      where: { id: params.userId },
      select: { complimentaryProUntil: true },
    });
    if (!user) return null;

    let current = user.complimentaryProUntil;
    let latest: Date | null = current;

    for (const grant of pending) {
      const candidate = resolveGrantUntil({
        now,
        durationMonths: grant.durationMonths,
        endsAt: grant.endsAt,
      });
      const { until } = laterDate(current, candidate);
      current = until;
      latest = until;

      await tx.manualGrant.update({
        where: { id: grant.id },
        data: {
          appliedAt: now,
          resultingUntil: until,
        },
      });
    }

    if (
      latest &&
      (!user.complimentaryProUntil ||
        latest.getTime() !== user.complimentaryProUntil.getTime())
    ) {
      await tx.user.update({
        where: { id: params.userId },
        data: { complimentaryProUntil: latest },
      });
    }

    return latest;
  });
}

export function manualGrantStatus(grant: {
  appliedAt: Date | null;
  resultingUntil: Date | null;
}): "pending" | "applied" {
  return grant.appliedAt ? "applied" : "pending";
}

export function toCsv(rows: string[][]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const value = cell ?? "";
          if (/[",\n\r]/.test(value)) {
            return `"${value.replace(/"/g, '""')}"`;
          }
          return value;
        })
        .join(","),
    )
    .join("\n");
}