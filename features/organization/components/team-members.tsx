"use client";

import type { FormEvent, ReactNode } from "react";
import { Check } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { OrgMember } from "@/features/organization/api/use-organization";
import {
  ASSIGNABLE_ORG_ROLES,
  orgRoleLabel,
  type AssignableOrgRole,
} from "@/features/organization/lib/permissions";
import { cn } from "@/lib/utils";

function RoleSelect({
  id,
  label,
  value,
  disabled,
  onChange,
}: {
  id?: string;
  label?: string;
  value: string;
  disabled?: boolean;
  onChange: (role: AssignableOrgRole) => void;
}) {
  return (
    <Select
      value={value}
      onValueChange={(role) => onChange(role as AssignableOrgRole)}
      disabled={disabled}
    >
      <SelectTrigger id={id} aria-label={label} className="w-full bg-surface-raised sm:w-44">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {ASSIGNABLE_ORG_ROLES.map((role) => (
            <SelectItem key={role} value={role}>
              {orgRoleLabel(role)}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

/** Email and role of someone to add, with room for more options below. */
export function AddPersonForm({
  idPrefix,
  title,
  note,
  submitLabel,
  email,
  role,
  pending,
  onEmail,
  onRole,
  onSubmit,
  children,
}: {
  idPrefix: string;
  title: string;
  note: string;
  submitLabel: string;
  email: string;
  role: AssignableOrgRole;
  pending: boolean;
  onEmail: (email: string) => void;
  onRole: (role: AssignableOrgRole) => void;
  onSubmit: () => void;
  children?: ReactNode;
}) {
  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit();
  }
  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-4 rounded-[var(--radius-lg)] bg-surface-sunken p-4"
    >
      <div className="flex flex-col gap-0.5">
        <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
        <p className="text-[13px] text-text-secondary">{note}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <Field>
          <FieldLabel htmlFor={`${idPrefix}-email`}>Email</FieldLabel>
          <Input
            id={`${idPrefix}-email`}
            type="email"
            required
            value={email}
            onChange={(event) => onEmail(event.target.value)}
            placeholder="colleague@company.com"
            autoComplete="off"
            className="bg-surface-raised!"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${idPrefix}-role`}>Role</FieldLabel>
          <RoleSelect id={`${idPrefix}-role`} value={role} onChange={onRole} />
        </Field>
      </div>
      {children}
      <Button type="submit" className="sm:self-start" disabled={pending}>
        {submitLabel}
      </Button>
    </form>
  );
}

/** Pick any number of workspaces. A tick marks the chosen ones. */
export function WorkspacePicker({
  workspaces,
  selected,
  disabled,
  onChange,
}: {
  workspaces: Array<{ id: string; name: string }>;
  selected: string[];
  disabled?: boolean;
  onChange: (workspaceIds: string[]) => void;
}) {
  return (
    <ToggleGroup
      type="multiple"
      variant="outline"
      size="sm"
      spacing={1.5}
      value={selected}
      disabled={disabled}
      onValueChange={onChange}
      aria-label="Workspaces"
      className="flex-wrap"
    >
      {workspaces.map((workspace) => (
        <ToggleGroupItem
          key={workspace.id}
          value={workspace.id}
          className="group/workspace h-7 gap-1 px-2 text-[13px] text-text-secondary shadow-none data-[state=on]:border-border-strong data-[state=on]:bg-surface-raised data-[state=on]:text-text-primary"
        >
          <Check className="hidden group-data-[state=on]/workspace:block" aria-hidden />
          {workspace.name}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

export function MemberRow({
  member,
  isSelf,
  editable,
  removable,
  pending,
  onRole,
  onRemove,
  children,
}: {
  member: OrgMember;
  isSelf: boolean;
  editable: boolean;
  removable: boolean;
  pending: boolean;
  onRole: (role: AssignableOrgRole) => void;
  onRemove: () => void;
  children?: ReactNode;
}) {
  const name = member.user.name?.trim() || member.user.email;
  return (
    <Item role="listitem" size="sm" className="items-start gap-x-3 rounded-none border-0 border-b border-border-default last:border-b-0 px-0">
      <ItemMedia>
        <Avatar>
          <AvatarImage src={member.user.avatar ?? undefined} alt="" />
          <AvatarFallback className="bg-surface-sunken text-xs text-text-secondary dark:bg-white/12">
            {name.slice(0, 1).toUpperCase()}
          </AvatarFallback>
        </Avatar>
      </ItemMedia>
      <ItemContent className="min-w-0 basis-48 gap-0">
        <ItemTitle className="max-w-full">
          <span className="truncate">{name}</span>
          {isSelf ? <span className="font-normal text-text-muted">(you)</span> : null}
        </ItemTitle>
        {name === member.user.email ? null : (
          <ItemDescription className="truncate">{member.user.email}</ItemDescription>
        )}
        {children ? <div className="pt-2">{children}</div> : null}
      </ItemContent>
      <ItemActions className={cn("gap-1.5", editable && "w-full pl-11 sm:w-auto sm:pl-0")}>
        {editable ? (
          <RoleSelect
            label={`Role of ${name}`}
            value={member.role}
            disabled={pending}
            onChange={onRole}
          />
        ) : (
          <span className="px-1 text-text-secondary">{orgRoleLabel(member.role)}</span>
        )}
        {removable ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={onRemove}
            aria-label={isSelf ? undefined : `Remove ${name}`}
          >
            {isSelf ? "Leave" : "Remove"}
          </Button>
        ) : null}
      </ItemActions>
    </Item>
  );
}
