import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin";
import {
  isValidEmail,
  normalizeEmail,
  parseEmailList,
  toCsv,
} from "@/lib/complimentary-pro";
import { prisma } from "@/lib/prisma";

const patchSchema = z.object({
  active: z.boolean().optional(),
  label: z.string().trim().max(200).optional().nullable(),
  allowedEmailText: z.string().max(500_000).optional(),
  allowedEmails: z.array(z.string()).max(5_000).optional(),
  replaceAllowedEmails: z.boolean().optional(),
});

type RouteContext = { params: Promise<{ id: string }> };

function collectAllowedEmails(input: {
  allowedEmails?: string[];
  allowedEmailText?: string;
}): string[] {
  const emails = new Set<string>();

  for (const raw of input.allowedEmails ?? []) {
    const email = normalizeEmail(raw);
    if (isValidEmail(email)) emails.add(email);
  }

  if (input.allowedEmailText?.trim()) {
    for (const email of parseEmailList(input.allowedEmailText).emails) {
      emails.add(email);
    }
  }

  return [...emails];
}

export async function GET(request: Request, context: RouteContext) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const { id } = await context.params;
  const url = new URL(request.url);
  const format = url.searchParams.get("format");

  const code = await prisma.redeemCode.findUnique({
    where: { id },
    include: {
      allowedEmails: { orderBy: { email: "asc" } },
      redemptions: {
        orderBy: { redeemedAt: "desc" },
        include: {
          user: { select: { id: true, email: true, name: true } },
        },
      },
      _count: { select: { redemptions: true, allowedEmails: true } },
    },
  });

  if (!code) {
    return NextResponse.json({ error: "Code not found" }, { status: 404 });
  }

  if (format === "csv") {
    const rows = [
      ["redemptionId", "userId", "email", "name", "redeemedAt"],
      ...code.redemptions.map((row) => [
        row.id,
        row.userId,
        row.user.email,
        row.user.name,
        row.redeemedAt.toISOString(),
      ]),
    ];
    return new NextResponse(toCsv(rows), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="redeem-${code.code}-redemptions.csv"`,
      },
    });
  }

  return NextResponse.json({
    code: {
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
      allowedEmails: code.allowedEmails.map((row) => row.email),
      redemptions: code.redemptions.map((row) => ({
        id: row.id,
        userId: row.userId,
        email: row.user.email,
        name: row.user.name,
        redeemedAt: row.redeemedAt.toISOString(),
      })),
    },
  });
}

export async function PATCH(request: Request, context: RouteContext) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const { id } = await context.params;

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  const existing = await prisma.redeemCode.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Code not found" }, { status: 404 });
  }

  const allowedEmails = collectAllowedEmails(parsed.data);

  const updated = await prisma.$transaction(async (tx) => {
    if (parsed.data.replaceAllowedEmails) {
      await tx.redeemCodeAllowedEmail.deleteMany({ where: { codeId: id } });
      if (allowedEmails.length > 0) {
        await tx.redeemCodeAllowedEmail.createMany({
          data: allowedEmails.map((email) => ({ codeId: id, email })),
          skipDuplicates: true,
        });
      }
    } else if (allowedEmails.length > 0) {
      await tx.redeemCodeAllowedEmail.createMany({
        data: allowedEmails.map((email) => ({ codeId: id, email })),
        skipDuplicates: true,
      });
    }

    return tx.redeemCode.update({
      where: { id },
      data: {
        ...(parsed.data.active !== undefined
          ? { active: parsed.data.active }
          : {}),
        ...(parsed.data.label !== undefined
          ? { label: parsed.data.label?.trim() || null }
          : {}),
      },
      include: {
        _count: { select: { redemptions: true, allowedEmails: true } },
      },
    });
  });

  return NextResponse.json({
    code: {
      id: updated.id,
      code: updated.code,
      label: updated.label,
      durationMonths: updated.durationMonths,
      maxRedemptions: updated.maxRedemptions,
      expiresAt: updated.expiresAt?.toISOString() ?? null,
      active: updated.active,
      createdAt: updated.createdAt.toISOString(),
      redemptionCount: updated._count.redemptions,
      allowedEmailCount: updated._count.allowedEmails,
    },
  });
}