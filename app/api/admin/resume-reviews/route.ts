import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin";
import { RESUME_REVIEW_PENDING } from "@/lib/resume-review";

export const dynamic = "force-dynamic";

export async function GET() {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const rows = await prisma.portfolio.findMany({
    where: { resumeReviewStatus: RESUME_REVIEW_PENDING },
    orderBy: { updatedAt: "desc" },
    take: 100,
    select: {
      id: true,
      slug: true,
      title: true,
      resumeHiddenTextFound: true,
      resumeHiddenTextChars: true,
      resumeInjectionFlagged: true,
      resumeReviewStatus: true,
      resumeReviewReason: true,
      updatedAt: true,
      user: { select: { id: true, name: true, email: true } },
    },
  });

  return NextResponse.json({ reviews: rows });
}
