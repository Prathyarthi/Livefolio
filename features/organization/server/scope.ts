import { ORG_BILLING_SELECT, orgPlanTier } from "@/lib/org-entitlements";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { ServiceError } from "@/lib/service-error";
import {
  listAccessibleWorkspaces,
  requireOrgMember,
} from "@/features/organization/lib/org-access";
import type { OrgRole } from "@/features/organization/lib/permissions";

/**
 * Who is asking, and which workspaces of the company they can open. Company-wide
 * queries filter by `workspaceIds`, so nobody sees another team's data.
 */
export async function loadCompanyScope(
  request: Request,
  orgSlug: string,
  workspaceId: string | null = null,
) {
  const session = await getSession(request);
  if (!session) throw new ServiceError(401, "Unauthorized");
  const found = await prisma.organization.findUnique({
    where: { slug: orgSlug },
    select: { ...ORG_BILLING_SELECT, name: true },
  });
  if (!found) throw new ServiceError(404, "Organization not found");
  const organization = { id: found.id, slug: found.slug, name: found.name };
  const membership = await requireOrgMember(organization.id, session.userId);
  if (!membership) throw new ServiceError(403, "Forbidden");

  const workspaces = await listAccessibleWorkspaces(
    organization.id,
    session.userId,
    membership.role,
  );
  const workspaceIds = workspaces
    .map((workspace) => workspace.id)
    .filter((id) => workspaceId === null || id === workspaceId);
  if (workspaceId !== null && workspaceIds.length === 0) {
    throw new ServiceError(404, "Workspace not found");
  }
  return {
    userId: session.userId,
    role: membership.role as OrgRole,
    organization,
    organizationId: organization.id,
    /** The company and what it pays for, as the plan checks take it. */
    plan: { slug: organization.slug, tier: orgPlanTier(found) },
    workspaceIds,
  };
}

export type CompanyScope = Awaited<ReturnType<typeof loadCompanyScope>>;
