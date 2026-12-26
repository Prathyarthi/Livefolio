"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { ItemGroup } from "@/components/ui/item";
import {
  useAddWorkspaceMember,
  useRemoveWorkspaceMember,
  useUpdateOrgMemberRole,
  useWorkspaceMembers,
  type OrgMember,
} from "@/features/organization/api/use-organization";
import { AddPersonForm, MemberRow } from "@/features/organization/components/team-members";
import { ListSkeleton, QueryError } from "@/features/organization/components/workspace-ui";
import {
  canManageOrganization,
  type AssignableOrgRole,
} from "@/features/organization/lib/permissions";

export function WorkspaceTeamSection({
  orgSlug,
  workspaceId,
  canManage,
  viewerRole,
}: {
  orgSlug: string;
  workspaceId: string;
  canManage: boolean;
  viewerRole: string;
}) {
  const router = useRouter();
  const { data: session } = useSession();
  const viewerUserId = session?.user?.id;
  const { data: members, isLoading, error, refetch } = useWorkspaceMembers(
    orgSlug,
    workspaceId,
  );
  const addMember = useAddWorkspaceMember(orgSlug, workspaceId);
  const updateRole = useUpdateOrgMemberRole(orgSlug);
  const removeMember = useRemoveWorkspaceMember(orgSlug, workspaceId);

  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AssignableOrgRole>("recruiter");

  async function handleAdd() {
    try {
      const result = await addMember.mutateAsync({
        email: email.trim(),
        role,
      });
      toast.success("invited" in result ? "Invite sent" : "Member added");
      setEmail("");
      setRole("recruiter");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to add member",
      );
    }
  }

  async function handleRoleChange(member: OrgMember, nextRole: string) {
    if (nextRole === member.role) return;
    try {
      await updateRole.mutateAsync({ memberId: member.id, role: nextRole });
      toast.success("Role updated");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to update role",
      );
    }
  }

  async function handleRemove(member: OrgMember) {
    const isSelf = member.user.id === viewerUserId;
    try {
      await removeMember.mutateAsync(member.id);
      toast.success(isSelf ? "You left this workspace" : "Member removed");
      if (isSelf) router.push(`/company/${orgSlug}/dashboard`);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to remove member",
      );
    }
  }

  function canEditMember(member: OrgMember) {
    if (!canManage) return false;
    if (member.role === "owner") return false;
    if (member.role === "admin" && viewerRole !== "owner") return false;
    return true;
  }

  function canRemoveMember(member: OrgMember) {
    if (canManageOrganization(member.role)) return false;
    const isSelf = member.user.id === viewerUserId;
    if (isSelf) return true;
    return canEditMember(member);
  }

  return (
    <section className="flex flex-col gap-4 border-t border-border-default pt-8">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-sm font-semibold text-text-primary">People in this workspace</h3>
        <p className="text-[13px] text-text-secondary">
          Owners and admins are always included. Removing someone here keeps them in the
          company.
        </p>
      </div>

      {canManage ? (
        <AddPersonForm
          idPrefix="workspace-member"
          title="Add someone"
          note="People already in the company are added right away. Anyone else gets an email invite."
          submitLabel="Add"
          email={email}
          role={role}
          pending={addMember.isPending}
          onEmail={setEmail}
          onRole={setRole}
          onSubmit={() => void handleAdd()}
        />
      ) : null}

      {isLoading ? (
        <ListSkeleton rows={3} />
      ) : error ? (
        <QueryError error={error} onRetry={() => void refetch()} />
      ) : (members ?? []).length === 0 ? (
        <p className="text-sm text-text-secondary">Nobody is in this workspace yet.</p>
      ) : (
        <ItemGroup className="border-y border-border-default">
          {(members ?? []).map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              isSelf={member.user.id === viewerUserId}
              editable={canEditMember(member)}
              removable={canRemoveMember(member)}
              pending={updateRole.isPending || removeMember.isPending}
              onRole={(next) => void handleRoleChange(member, next)}
              onRemove={() => void handleRemove(member)}
            />
          ))}
        </ItemGroup>
      )}
    </section>
  );
}
