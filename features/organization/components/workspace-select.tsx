"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useOrganization } from "@/features/organization/api/use-organization";

const ALL = "__all";

/** The workspace in `?workspace=`, ignored unless the viewer can open it. */
export function useWorkspaceParam(orgSlug: string) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { data: org, isLoading } = useOrganization(orgSlug);
  const workspaces = org?.workspaces ?? [];
  const requested = searchParams.get("workspace");
  const workspace = workspaces.find((ws) => ws.id === requested) ?? null;

  function setWorkspaceId(id: string | null) {
    const next = new URLSearchParams(searchParams.toString());
    if (id) next.set("workspace", id);
    else next.delete("workspace");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  return { workspaces, workspace, setWorkspaceId, isLoading };
}

export function WorkspaceSelect({
  id,
  workspaces,
  value,
  onChange,
  allowAll = false,
  disabled,
  className,
}: {
  id?: string;
  workspaces: Array<{ id: string; name: string }>;
  value: string | null;
  onChange: (id: string | null) => void;
  /** Offers "All workspaces", for filters rather than form fields. */
  allowAll?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Select
      value={value ?? (allowAll ? ALL : "")}
      onValueChange={(next) => onChange(next === ALL ? null : next)}
      disabled={disabled}
    >
      {/* With an id, the field's own visible label names it. */}
      <SelectTrigger id={id} aria-label={id ? undefined : "Workspace"} className={className}>
        <SelectValue placeholder="Choose a workspace" />
      </SelectTrigger>
      <SelectContent>
        {allowAll ? <SelectItem value={ALL}>All workspaces</SelectItem> : null}
        {workspaces.map((ws) => (
          <SelectItem key={ws.id} value={ws.id}>
            {ws.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
