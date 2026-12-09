import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin";
import {
  applyManualGrants,
  isValidEmail,
  manualGrantStatus,
  normalizeEmail,
  parseEmailList,
  toCsv,
} from "@/lib/complimentary-pro";
import { prisma } from "@/lib/prisma";

const grantSchema = z
  .object({
    emails: z.array(z.string()).max(500).optional(),
    emailText: z.string().max(100_000).optional(),
    durationMonths: z.number().int().positive().max(120).optional().nullable(),
    endsAt: z.string().datetime().optional().nullable(),
    note: z.string().trim().max(2000).optional().nullable(),
  })
  .refine(
    (value) =>
      (value.durationMonths != null && value.durationMonths > 0) ||
      Boolean(value.endsAt),
    { message: "Provide durationMonths or endsAt" },
  );

function collectEmails(input: {
  emails?: string[];
  emailText?: string;
}): { emails: string[]; invalid: string[] } {
  const emails = new Set<string>();
  const invalid: string[] = [];

  for (const raw of input.emails ?? []) {
    const email = normalizeEmail(raw);
    if (isValidEmail(email)) emails.add(email);
    else if (raw.trim()) invalid.push(raw.trim());
  }

  if (input.emailText?.trim()) {
    const parsed = parseEmailList(input.emailText);
    for (const email of parsed.emails) emails.add(email);
    invalid.push(...parsed.invalid);
  }

  return { emails: [...emails], invalid };
}

export async function GET(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const url = new URL(request.url);
  const format = url.searchParams.get("format");
  const limit = Math.min(
    500,
    Math.max(1, Number(url.searchParams.get("limit") ?? "100") || 100),
  );

  const grants = await prisma.manualGrant.findMany({
    orderBy: { grantedAt: "desc" },
    take: limit,
  });

  if (format === "csv") {
    const rows = [
      [
        "id",
        "email",
        "status",
        "durationMonths",
        "endsAt",
        "grantedBy",
        "grantedAt",
        "appliedAt",
        "resultingUntil",
        "note",
      ],
      ...grants.map((grant) => [
        grant.id,
        grant.email,
        manualGrantStatus(grant),
        grant.durationMonths?.toString() ?? "",
        grant.endsAt?.toISOString() ?? "",
        grant.grantedBy,
        grant.grantedAt.toISOString(),
        grant.appliedAt?.toISOString() ?? "",
        grant.resultingUntil?.toISOString() ?? "",
        grant.note ?? "",
      ]),
    ];

    return new NextResponse(toCsv(rows), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="manual-grants.csv"`,
      },
    });
  }

  return NextResponse.json({
    grants: grants.map((grant) => ({
      id: grant.id,
      email: grant.email,
      status: manualGrantStatus(grant),
      durationMonths: grant.durationMonths,
      endsAt: grant.endsAt?.toISOString() ?? null,
      grantedBy: grant.grantedBy,
      grantedAt: grant.grantedAt.toISOString(),
      appliedAt: grant.appliedAt?.toISOString() ?? null,
      resultingUntil: grant.resultingUntil?.toISOString() ?? null,
      note: grant.note,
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

  const parsed = grantSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  const { emails, invalid } = collectEmails(parsed.data);
  if (emails.length === 0) {
    return NextResponse.json(
      { error: "Provide at least one valid email", invalid },
      { status: 400 },
    );
  }

  const endsAt = parsed.data.endsAt ? new Date(parsed.data.endsAt) : null;
  if (endsAt && Number.isNaN(endsAt.getTime())) {
    return NextResponse.json({ error: "Invalid endsAt" }, { status: 400 });
  }

  const results = await applyManualGrants({
    emails,
    durationMonths: parsed.data.durationMonths,
    endsAt,
    grantedBy: admin.email,
    note: parsed.data.note,
  });

  return NextResponse.json({ results, invalid });
}