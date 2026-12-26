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
  const organization = await prisma.organization.findUnique({
    where: { slug: orgSlug },
    select: { id: true, slug: true, name: true },
  });
  if (!organization) throw new ServiceError(404, "Organization not found");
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
    workspaceIds,
  };
}

export type CompanyScope = Awaited<ReturnType<typeof loadCompanyScope>>;
