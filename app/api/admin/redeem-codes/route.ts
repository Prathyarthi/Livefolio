import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin";
import {
  isValidEmail,
  normalizeEmail,
  normalizeRedeemCode,
  parseEmailList,
} from "@/lib/complimentary-pro";
import { prisma } from "@/lib/prisma";

const createSchema = z.object({
  code: z.string().trim().min(3).max(64),
  label: z.string().trim().max(200).optional().nullable(),
  durationMonths: z.number().int().positive().max(120),
  maxRedemptions: z.number().int().positive().max(1_000_000).optional().nullable(),
  expiresAt: z.string().datetime().optional().nullable(),
  allowedEmails: z.array(z.string()).max(5_000).optional(),
  allowedEmailText: z.string().max(500_000).optional(),
});

function collectAllowedEmails(input: {
  allowedEmails?: string[];
  allowedEmailText?: string;
}): { emails: string[]; invalid: string[] } {
  const emails = new Set<string>();
  const invalid: string[] = [];

  for (const raw of input.allowedEmails ?? []) {
    const email = normalizeEmail(raw);
    if (isValidEmail(email)) emails.add(email);
    else if (raw.trim()) invalid.push(raw.trim());
  }

  if (input.allowedEmailText?.trim()) {
    const parsed = parseEmailList(input.allowedEmailText);
    for (const email of parsed.emails) emails.add(email);
    invalid.push(...parsed.invalid);
  }

  return { emails: [...emails], invalid };
}

export async function GET() {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const codes = await prisma.redeemCode.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      _count: {
        select: { redemptions: true, allowedEmails: true },
      },
    },
  });

  return NextResponse.json({
    codes: codes.map((code) => ({
      id: code.id,
      code: code.code,
      label: code.label,
      durationMonths: code.durationMonths,
      maxRedemptions: code.maxRedemptions,
      expiresAt: code.expiresAt?.toISOString() ?? null,
      active: code.active,
      createdAt: code.createdAt.toISOString(),
      redemptionCount: code._count.redemptions,
      allowedEmailCount: code._count.allowedEmails,
    })),
  });
}

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = createSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  const code = normalizeRedeemCode(parsed.data.code);
  const expiresAt = parsed.data.expiresAt
    ? new Date(parsed.data.expiresAt)
    : null;
  if (expiresAt && Number.isNaN(expiresAt.getTime())) {
    return NextResponse.json({ error: "Invalid expiresAt" }, { status: 400 });
  }

  const { emails: allowedEmails, invalid } = collectAllowedEmails(parsed.data);

  try {
    const created = await prisma.redeemCode.create({
      data: {
        code,
        label: parsed.data.label?.trim() || null,
        durationMonths: parsed.data.durationMonths,
        maxRedemptions: parsed.data.maxRedemptions ?? null,
        expiresAt,
        active: true,
        allowedEmails:
          allowedEmails.length > 0
            ? {
                create: allowedEmails.map((email) => ({ email })),
              }
            : undefined,
      },
      include: {
        _count: {
          select: { redemptions: true, allowedEmails: true },
        },
      },
    });

    return NextResponse.json({
      code: {
        id: created.id,
        code: created.code,
        label: created.label,
        durationMonths: created.durationMonths,
        maxRedemptions: created.maxRedemptions,
        expiresAt: created.expiresAt?.toISOString() ?? null,
        active: created.active,
        createdAt: created.createdAt.toISOString(),
        redemptionCount: created._count.redemptions,
        allowedEmailCount: created._count.allowedEmails,
      },
      invalid,
    });
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      return NextResponse.json(
        { error: "A code with that value already exists" },
        { status: 409 },
      );
    }
    throw error;
  }
}