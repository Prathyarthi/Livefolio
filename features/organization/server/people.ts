import { prisma } from "@/lib/prisma";
import { canManageOrganization } from "@/features/organization/lib/permissions";

/** Name by user ID, for those of `userIds` who can open the workspace. */
export async function usersWithWorkspaceAccess(
  organizationId: string,
  workspaceId: string,
  userIds: string[],
): Promise<Map<string, string>> {
  if (userIds.length === 0) return new Map();
  const [members, assigned] = await Promise.all([
    prisma.organizationMember.findMany({
      where: { organizationId, userId: { in: userIds } },
      select: { userId: true, role: true, user: { select: { name: true } } },
    }),
    prisma.workspaceMember.findMany({
      where: { workspaceId, workspace: { organizationId }, userId: { in: userIds } },
      select: { userId: true },
    }),
  ]);
  const inWorkspace = new Set(assigned.map((row) => row.userId));
  return new Map(
    members
      .filter((row) => canManageOrganization(row.role) || inWorkspace.has(row.userId))
      .map((row) => [row.userId, row.user.name]),
  );
}
