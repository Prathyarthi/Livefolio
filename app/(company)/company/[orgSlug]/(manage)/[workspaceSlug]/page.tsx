"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  useWorkspace,
  useWorkspaceDashboard,
} from "@/features/organization/api/use-organization";
import {
  WorkspaceDashboard,
  WorkspaceDashboardSkeleton,
} from "@/features/organization/components/workspace-dashboard";
import { QueryError } from "@/features/organization/components/workspace-ui";

export default function CompanyOverviewPage() {
  const params = useParams<{ orgSlug: string; workspaceSlug: string }>();
  const orgSlug = params.orgSlug;
  const workspaceSlug = params.workspaceSlug;
  const { data: workspace, isLoading, error, refetch } = useWorkspace(
    orgSlug,
    workspaceSlug,
  );
  const {
    data: dashboard,
    isLoading: dashboardLoading,
    error: dashboardError,
    refetch: refetchDashboard,
  } = useWorkspaceDashboard(orgSlug, workspaceSlug);

  if (isLoading || dashboardLoading) {
    return <WorkspaceDashboardSkeleton />;
  }

  if (error || !workspace) {
    return (
      <div className="p-8">
        <h1 className="text-h3 text-text-primary">Workspace not found</h1>
        <p className="mt-2 text-body-sm text-text-secondary">
          You may not have access to this workspace.
        </p>
        <Button asChild className="mt-4" variant="outline">
          <Link href={`/company/${orgSlug}/dashboard`}>Organization</Link>
        </Button>
      </div>
    );
  }

  if (dashboardError || !dashboard) {
    return (
      <div className="mx-auto w-full max-w-[1200px] space-y-4 p-4 md:p-8">
        <QueryError
          error={dashboardError}
          fallback="Couldn't load the hiring dashboard."
          onRetry={() => {
            void refetch();
            void refetchDashboard();
          }}
        />
      </div>
    );
  }

  return (
    <WorkspaceDashboard
      orgSlug={orgSlug}
      workspaceSlug={workspaceSlug}
      data={dashboard}
    />
  );
}
