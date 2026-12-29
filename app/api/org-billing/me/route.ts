import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/auth-options";
import { prisma } from "@/lib/prisma";
import { getAvailableOrgSeatIntervals } from "@/lib/billing";
import { requireOrgMember } from "@/features/organization/lib/org-access";
import { canManageOrganization } from "@/features/organization/lib/permissions";
import { resolveOrgAccess } from "@/lib/org-entitlements";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const orgSlug = new URL(req.url).searchParams.get("orgSlug")?.trim();
  if (!orgSlug) {
    return NextResponse.json({ error: "orgSlug is required." }, { status: 400 });
  }

  const org = await prisma.organization.findUnique({
    where: { slug: orgSlug },
    select: {
      id: true,
      slug: true,
      name: true,
      subscriptionStatus: true,
      subscriptionCancelAtPeriodEnd: true,
      subscriptionCurrentPeriodEnd: true,
      subscriptionPlan: true,
      subscriptionSeats: true,
      razorpaySubscriptionId: true,
    },
  });
  if (!org) {
    return NextResponse.json({ error: "Organization not found." }, { status: 404 });
  }

  const membership = await requireOrgMember(org.id, session.user.id);
  if (!membership) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const access = await resolveOrgAccess(org);
  const proIntervals = getAvailableOrgSeatIntervals("pro");
  const currentSub = org.razorpaySubscriptionId
    ? await prisma.billingSubscription.findUnique({
        where: { providerSubscriptionId: org.razorpaySubscriptionId },
        select: {
          interval: true,
          createdAt: true,
          payments: {
            where: { status: "captured" },
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { createdAt: true },
          },
        },
      })
    : null;
  const now = Date.now();
  const [workflows, agents, agentRuns] = await Promise.all([
    prisma.workflow.count({ where: { organizationId: org.id } }),
    prisma.agent.count({ where: { organizationId: org.id } }),
    prisma.agentRun.count({
      where: { organizationId: org.id, createdAt: { gte: new Date(now - DAY_MS) } },
    }),
  ]);
  const periodEnd = org.subscriptionCurrentPeriodEnd;
  const businessIntervals = getAvailableOrgSeatIntervals("business");
  const sub = (org.subscriptionStatus ?? "").toLowerCase();
  const subscription =
    sub === "active"
      ? {
          status: "ACTIVE" as const,
          cancelAtPeriodEnd: org.subscriptionCancelAtPeriodEnd,
          currentPeriodEnd:
            org.subscriptionCurrentPeriodEnd?.toISOString() ?? null,
          /** Zero or less once the date has passed. */
          daysLeft: periodEnd ? Math.ceil((periodEnd.getTime() - now) / DAY_MS) : null,
          /** False when we set the plan up by hand, so nothing is charged. */
          billed: org.razorpaySubscriptionId !== null,
          startedAt: currentSub?.createdAt.toISOString() ?? null,
          lastPaymentAt: currentSub?.payments[0]?.createdAt.toISOString() ?? null,
        }
      : sub === "pending"
        ? {
            status: "PENDING" as const,
            cancelAtPeriodEnd: false,
            currentPeriodEnd:
              org.subscriptionCurrentPeriodEnd?.toISOString() ?? null,
          }
        : null;

  return NextResponse.json({
    razorpayReady: proIntervals.length + businessIntervals.length > 0,
    availableIntervals: proIntervals,
    planIntervals: { pro: proIntervals, business: businessIntervals },
    seats: org.subscriptionSeats ?? null,
    interval: currentSub?.interval ?? null,
    canManageBilling: canManageOrganization(membership.role),
    organization: { id: org.id, slug: org.slug, name: org.name },
    subscription,
    access,
    usage: { workflows, agents, agentRuns },
  });
}
