"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldTitle } from "@/components/ui/field";
import { Item, ItemActions, ItemContent, ItemGroup, ItemTitle } from "@/components/ui/item";
import {
  useAddOrgMember,
  useOrganization,
  useOrgInvites,
  useOrgMembers,
  useRemoveOrgMember,
  useRevokeOrgInvite,
  useUpdateOrgMemberRole,
  type OrgMember,
} from "@/features/organization/api/use-organization";
import { SettingsHeader } from "@/features/organization/components/settings-shell";
import {
  AddPersonForm,
  MemberRow,
  WorkspacePicker,
} from "@/features/organization/components/team-members";
import { ListSkeleton, QueryError } from "@/features/organization/components/workspace-ui";
import {
  canManageOrganization,
  orgRoleLabel,
  type AssignableOrgRole,
} from "@/features/organization/lib/permissions";

export function CompanyTeamSection({ orgSlug }: { orgSlug: string }) {
  const router = useRouter();
  const { data: session } = useSession();
  const viewerUserId = session?.user?.id;
  const { data: org } = useOrganization(orgSlug);
  const canManage = org?.permissions.manageOrganization ?? false;
  const viewerRole = org?.role;
  const { data: members, isLoading, error, refetch } = useOrgMembers(orgSlug);
  const { data: invites } = useOrgInvites(orgSlug, canManage);
  const addMember = useAddOrgMember(orgSlug);
  const revokeInvite = useRevokeOrgInvite(orgSlug);
  const updateRole = useUpdateOrgMemberRole(orgSlug);
  const removeMember = useRemoveOrgMember(orgSlug);
  const workspaces = org?.workspaces ?? [];

  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AssignableOrgRole>("recruiter");
  // Everything until someone picks.
  const [picked, setPicked] = useState<string[] | null>(null);
  const invitedTo = picked ?? workspaces.map((workspace) => workspace.id);

  async function handleAdd() {
    if (workspaces.length > 0 && invitedTo.length === 0) {
      toast.error("Pick at least one workspace");
      return;
    }
    try {
      await addMember.mutateAsync({
        email: email.trim(),
        role,
        workspaceIds: invitedTo,
      });
      toast.success("Invite sent");
      setEmail("");
      setRole("recruiter");
      setPicked(null);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to send invite",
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

  async function handleWorkspaces(member: OrgMember, workspaceIds: string[]) {
    try {
      await updateRole.mutateAsync({
        memberId: member.id,
        workspaceIds,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't change workspaces");
    }
  }

  async function handleRemove(member: OrgMember) {
    const isSelf = member.user.id === viewerUserId;
    try {
      await removeMember.mutateAsync(member.id);
      toast.success(isSelf ? "You left the company" : "Member removed");
      if (isSelf) router.push("/company");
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
    const isSelf = member.user.id === viewerUserId;
    if (isSelf && member.role !== "owner") return true;
    return canEditMember(member);
  }

  return (
    <section className="flex flex-col gap-6">
      <SettingsHeader
        title="Team"
        description="Recruiters and hiring managers only see the workspaces they're in. Owners and admins see all of them."
      />

      {canManage ? (
        <AddPersonForm
          idPrefix="member"
          title="Invite someone"
          note="They get an email and join once they accept."
          submitLabel="Send invite"
          email={email}
          role={role}
          pending={addMember.isPending}
          onEmail={setEmail}
          onRole={setRole}
          onSubmit={() => void handleAdd()}
        >
          {workspaces.length > 1 && !canManageOrganization(role) ? (
            <Field>
              <FieldTitle>Workspaces</FieldTitle>
              <WorkspacePicker
                workspaces={workspaces}
                selected={invitedTo}
                onChange={setPicked}
              />
            </Field>
          ) : null}
        </AddPersonForm>
      ) : null}

      {isLoading ? (
        <ListSkeleton rows={3} />
      ) : error ? (
        <QueryError error={error} onRetry={() => void refetch()} />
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
            >
              {workspaces.length < 2 || canManageOrganization(member.role) ? null : canManage ? (
                <WorkspacePicker
                  workspaces={workspaces}
                  selected={member.workspaceIds}
                  disabled={updateRole.isPending}
                  onChange={(ids) => void handleWorkspaces(member, ids)}
                />
              ) : (
                <p className="text-[13px] text-text-secondary">
                  {workspaces
                    .filter((workspace) => member.workspaceIds.includes(workspace.id))
                    .map((workspace) => workspace.name)
                    .join(", ") || "No workspaces you can see"}
                </p>
              )}
            </MemberRow>
          ))}
        </ItemGroup>
      )}

      {canManage && invites && invites.length > 0 ? (
        <section>
          <h3 className="text-sm font-semibold text-text-primary">Waiting to accept</h3>
          <ItemGroup className="mt-2 border-y border-border-default">
            {invites.map((invite) => (
              <Item key={invite.id} role="listitem" size="sm" className="rounded-none border-0 border-b border-border-default last:border-b-0 px-0">
                <ItemContent className="min-w-0">
                  <ItemTitle className="max-w-full truncate">{invite.email}</ItemTitle>
                </ItemContent>
                <ItemActions>
                  <span className="text-text-secondary">{orgRoleLabel(invite.role)}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={revokeInvite.isPending}
                    aria-label={`Revoke the invite to ${invite.email}`}
                    onClick={() =>
                      revokeInvite.mutate(invite.id, {
                        onSuccess: () => toast.success("Invite revoked"),
                        onError: (failure) => toast.error(failure.message),
                      })
                    }
                  >
                    Revoke
                  </Button>
                </ItemActions>
              </Item>
            ))}
          </ItemGroup>
        </section>
      ) : null}
    </section>
  );
}
