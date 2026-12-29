import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin";
import {
  RESUME_REVIEW_PENDING,
  RESUME_REVIEW_REVIEWED,
} from "@/lib/resume-review";

export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const { id } = await context.params;
  const existing = await prisma.portfolio.findUnique({
    where: { id },
    select: { id: true, resumeReviewStatus: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Portfolio not found" }, { status: 404 });
  }
  if (existing.resumeReviewStatus !== RESUME_REVIEW_PENDING) {
    return NextResponse.json(
      { error: "This resume is not waiting for review" },
      { status: 400 },
    );
  }

  const updated = await prisma.portfolio.update({
    where: { id },
    data: {
      resumeReviewStatus: RESUME_REVIEW_REVIEWED,
      resumeReviewedAt: new Date(),
    },
    select: {
      id: true,
      resumeReviewStatus: true,
      resumeReviewedAt: true,
    },
  });

  return NextResponse.json({ review: updated });
}
