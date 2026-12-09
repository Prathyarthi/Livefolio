"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowRight, LayoutGrid, Plus, Settings } from "lucide-react";
import { toast } from "sonner";
import { BrandButton, Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ApiRequestError,
  useCreateWorkspace,
  type OrganizationDashboard as OrganizationDashboardData,
  type OrganizationDashboardWorkspace,
} from "@/features/organization/api/use-organization";
import { sanitizeHiringSlug } from "@/features/jobs/lib/slug";
import { workspacePath } from "@/features/organization/lib/paths";
import { stripRichTextToPlain } from "@/lib/rich-text";
import { cn } from "@/lib/utils";

function greetingForHour(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatCount(value: number) {
  return value.toLocaleString();
}

function MetricTile({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: number;
  tone?: "neutral" | "success";
}) {
  const active = tone === "success" && value > 0;
  return (
    <div
      className={cn(
        "flex min-h-36 flex-col rounded-[var(--radius-lg)] border p-5",
        active
          ? "border-success/30 bg-success-bg"
          : "border-border-default bg-surface-raised",
      )}
    >
      <p className="text-sm text-text-secondary">{label}</p>
      <p
        className={cn(
          "mt-3 text-4xl font-semibold tabular-nums tracking-tight",
          active ? "text-success" : "text-text-primary",
          value === 0 && !active && "text-text-muted",
        )}
      >
        {formatCount(value)}
      </p>
    </div>
  );
}

function workspaceLede(workspace: OrganizationDashboardWorkspace) {
  if (workspace.description?.trim()) return workspace.description.trim();
  if (workspace.needsReview > 0) {
    return `${formatCount(workspace.needsReview)} waiting for review`;
  }
  if (workspace.publishedJobs > 0) return null;
  if (workspace.totalJobs > 0) {
    return `${workspace.totalJobs} job${workspace.totalJobs === 1 ? "" : "s"} in progress`;
  }
  return "Ready for the first role";
}

function WorkspaceRowLink({
  orgSlug,
  workspace,
}: {
  orgSlug: string;
  workspace: OrganizationDashboardWorkspace;
}) {
  const lede = workspaceLede(workspace);

  return (
    <Link
      href={workspacePath(orgSlug, workspace.slug)}
      className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-5 transition-colors hover:bg-brand-primary/[0.03] sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] sm:gap-6 sm:px-5"
    >
      <div className="min-w-0">
        <div className="flex items-center gap-3">
          <span
            className="h-8 w-1 shrink-0 rounded-full bg-brand-secondary/0 transition-colors group-hover:bg-brand-secondary"
            aria-hidden
          />
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold tracking-tight text-text-primary">
              {workspace.name}
            </p>
            {lede ? (
              <p className="mt-0.5 line-clamp-1 text-sm text-text-secondary">
                {lede}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <div className="hidden items-baseline gap-6 sm:flex">
        <div>
          <p className="text-xl font-semibold tabular-nums tracking-tight text-text-primary">
            {formatCount(workspace.publishedJobs)}
          </p>
          <p className="text-xs text-text-muted">
            {workspace.publishedJobs === 1 ? "open role" : "open roles"}
          </p>
        </div>
        <div>
          <p
            className={cn(
              "text-xl font-semibold tabular-nums tracking-tight",
              workspace.needsReview > 0
                ? "text-brand-secondary"
                : workspace.applicants > 0
                  ? "text-text-primary"
                  : "text-text-muted",
            )}
          >
            {formatCount(
              workspace.needsReview > 0
                ? workspace.needsReview
                : workspace.applicants,
            )}
          </p>
          <p className="text-xs text-text-muted">
            {workspace.needsReview > 0
              ? "to review"
              : workspace.applicants === 1
                ? "applicant"
                : "applicants"}
          </p>
        </div>
      </div>

      <span className="inline-flex items-center gap-1.5 font-mono text-sm font-medium text-brand-primary transition-transform group-hover:translate-x-0.5">
        View
        <ArrowRight className="h-4 w-4" aria-hidden />
      </span>
    </Link>
  );
}

export function OrganizationDashboardSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1080px] space-y-8 p-4 md:p-8">
      <div className="space-y-2">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-9 w-72 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-36 w-full rounded-[var(--radius-lg)]" />
        ))}
      </div>
      <Skeleton className="h-64 w-full rounded-[var(--radius-xl)]" />
    </div>
  );
}

export function OrganizationDashboard({
  orgSlug,
  data,
}: {
  orgSlug: string;
  data: OrganizationDashboardData;
}) {
  const router = useRouter();
  const createWorkspace = useCreateWorkspace(orgSlug);
  const hour = new Date().getHours();
  const greeting = greetingForHour(hour);
  const name = data.greetingName;
  const orgName = stripRichTextToPlain(data.organization.name) || "Organization";
  const settingsHref = `/company/${orgSlug}/settings`;
  const canManage = data.permissions.manageOrganization;

  const [showCreate, setShowCreate] = useState(false);
  const [wsName, setWsName] = useState("");
  const [wsSlug, setWsSlug] = useState("");

  const workspaces = useMemo(() => {
    return [...data.workspaces].sort(
      (a, b) =>
        b.needsReview - a.needsReview ||
        b.applicants - a.applicants ||
        a.name.localeCompare(b.name),
    );
  }, [data.workspaces]);

  function openCreateDialog() {
    setWsName("");
    setWsSlug("");
    setShowCreate(true);
  }

  function closeCreateDialog() {
    if (createWorkspace.isPending) return;
    setShowCreate(false);
    setWsName("");
    setWsSlug("");
  }

  async function handleCreate() {
    if (!wsName.trim()) {
      toast.error("Workspace name is required");
      return;
    }
    try {
      const workspace = await createWorkspace.mutateAsync({
        name: wsName.trim(),
        slug: wsSlug.trim() || undefined,
      });
      toast.success("Workspace created");
      setShowCreate(false);
      router.push(workspacePath(orgSlug, workspace.slug));
    } catch (err) {
      const upgradeSlug =
        err &&
        typeof err === "object" &&
        "upgradeOrgSlug" in err &&
        typeof (err as { upgradeOrgSlug?: unknown }).upgradeOrgSlug === "string"
          ? (err as { upgradeOrgSlug: string }).upgradeOrgSlug
          : orgSlug;
      toast.error(
        err instanceof Error ? err.message : "Failed to create workspace",
        err instanceof ApiRequestError && err.upgradeRequired
          ? {
              action: {
                label: "Upgrade",
                onClick: () => router.push(`/company/${upgradeSlug}/billing`),
              },
            }
          : undefined,
      );
    }
  }

  return (
    <div className="min-h-full">
      <div className="mx-auto w-full max-w-[1080px] space-y-8 p-4 pb-16 md:p-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="font-mono text-xs uppercase tracking-wider text-text-secondary">
              {orgName}
            </p>
            <h1 className="text-balance text-2xl font-semibold tracking-tight text-text-primary md:text-3xl">
              {greeting}
              {name ? `, ${name}` : ""}
            </h1>
            <p className="max-w-xl text-sm text-text-secondary">
              Organization overview — then open a workspace for pipeline and
              applicant review.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canManage ? (
              <BrandButton onClick={openCreateDialog}>
                <Plus className="h-4 w-4" />
                New workspace
              </BrandButton>
            ) : null}
            <Button
              variant="ghost"
              size="icon-sm"
              asChild
              aria-label="Organization settings"
            >
              <Link href={settingsHref}>
                <Settings className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </header>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MetricTile label="Workspaces" value={data.metrics.workspaces} />
          <MetricTile label="Open roles" value={data.metrics.openRoles} />
          <MetricTile label="Applicants" value={data.metrics.applicants} />
          <MetricTile
            label="Hired"
            value={data.metrics.hired}
            tone="success"
          />
        </div>

        <section id="workspaces" className="scroll-mt-24 space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-lg font-semibold tracking-tight text-text-primary">
              Workspaces
            </h2>
            <p className="text-sm text-text-muted">
              {formatCount(workspaces.length)} total
            </p>
          </div>

          {workspaces.length === 0 ? (
            <div className="flex flex-col items-start rounded-[var(--radius-xl)] border border-dashed border-border-strong bg-surface-raised px-6 py-10 md:px-8">
              <LayoutGrid className="h-7 w-7 text-text-muted" aria-hidden />
              <h3 className="mt-3 text-lg font-semibold text-text-primary">
                No workspaces yet
              </h3>
              <p className="mt-1 max-w-md text-sm text-text-secondary">
                {canManage
                  ? "Create a workspace to start publishing jobs and collecting applications."
                  : "Ask an admin to create a workspace and add you to it."}
              </p>
              {canManage ? (
                <Button className="mt-5" onClick={openCreateDialog}>
                  <Plus className="h-4 w-4" />
                  Create workspace
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="divide-y divide-border-default overflow-hidden rounded-[var(--radius-xl)] border border-border-default bg-surface-raised shadow-[var(--shadow-card)]">
              {workspaces.map((workspace) => (
                <WorkspaceRowLink
                  key={workspace.id}
                  orgSlug={orgSlug}
                  workspace={workspace}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      <Dialog
        open={showCreate}
        onOpenChange={(open) => {
          if (open) openCreateDialog();
          else closeCreateDialog();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New workspace</DialogTitle>
            <DialogDescription>
              Keep hiring for different teams or role families separate.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="org-dash-ws-name">Name</Label>
              <Input
                id="org-dash-ws-name"
                value={wsName}
                onChange={(e) => setWsName(e.target.value)}
                placeholder="Engineering"
                autoFocus
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="org-dash-ws-slug">Slug</Label>
              <Input
                id="org-dash-ws-slug"
                value={wsSlug}
                onChange={(e) => setWsSlug(sanitizeHiringSlug(e.target.value))}
                placeholder={sanitizeHiringSlug(wsName) || "engineering"}
              />
              <p className="font-mono text-xs text-text-muted">
                /company/{orgSlug}/
                {wsSlug || sanitizeHiringSlug(wsName) || "…"}
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={closeCreateDialog}
              disabled={createWorkspace.isPending}
            >
              Cancel
            </Button>
            <Button
              onClick={() => void handleCreate()}
              disabled={createWorkspace.isPending}
            >
              Create workspace
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
