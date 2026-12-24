import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import {
  attributeViewer,
  type ViewerAttribution,
} from "@/features/connected-portfolio/lib/attribution";

/** Company of the signed-in viewer, when they are a company member. Never throws. */
export async function resolveViewerAttribution(
  request: Request,
  ownerUserId: string,
): Promise<ViewerAttribution | null> {
  try {
    const session = await getSession(request);
    if (!session || session.userId === ownerUserId) return null;
    const memberships = await prisma.organizationMember.findMany({
      where: { userId: session.userId },
      select: {
        createdAt: true,
        organization: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "asc" },
      take: 5,
    });
    return attributeViewer({
      viewerUserId: session.userId,
      ownerUserId,
      memberships: memberships.map((m) => ({
        organizationId: m.organization.id,
        organizationName: m.organization.name,
        createdAt: m.createdAt,
      })),
    });
  } catch (error) {
    console.error("[connected-portfolio.viewer] attribution failed", error);
    return null;
  }
}
