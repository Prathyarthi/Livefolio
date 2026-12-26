"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  useOrganizationDashboard,
  useWorkspaceDashboard,
} from "@/features/organization/api/use-organization";
import {
  OrganizationDashboard,
  OrganizationDashboardSkeleton,
} from "@/features/organization/components/organization-dashboard";
import {
  WorkspaceDashboard,
  WorkspaceDashboardSkeleton,
} from "@/features/organization/components/workspace-dashboard";
import { QueryError } from "@/features/organization/components/workspace-ui";
import { orgDashboardPath } from "@/features/organization/lib/paths";

export default function OrganizationDashboardPage() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const workspaceId = useSearchParams().get("workspace");
  return workspaceId ? (
    <WorkspaceView orgSlug={orgSlug} workspaceId={workspaceId} />
  ) : (
    <OrganizationView orgSlug={orgSlug} />
  );
}

function WorkspaceView({
  orgSlug,
  workspaceId,
}: {
  orgSlug: string;
  workspaceId: string;
}) {
  const { data, isLoading, error, refetch } = useWorkspaceDashboard(
    orgSlug,
    workspaceId,
  );

  if (isLoading) return <WorkspaceDashboardSkeleton />;

  if (error || !data) {
    return (
      <div className="mx-auto w-full max-w-[1200px] space-y-4 p-4 md:p-8">
        <QueryError
          error={error}
          fallback="Couldn't load this workspace."
          onRetry={() => void refetch()}
        />
        <Button asChild variant="outline">
          <Link href={orgDashboardPath(orgSlug)}>All workspaces</Link>
        </Button>
      </div>
    );
  }

  return <WorkspaceDashboard orgSlug={orgSlug} data={data} />;
}

function OrganizationView({ orgSlug }: { orgSlug: string }) {
  const {
    data: dashboard,
    isLoading,
    error,
    refetch,
  } = useOrganizationDashboard(orgSlug);

  if (isLoading) {
    return <OrganizationDashboardSkeleton />;
  }

  if (error || !dashboard) {
    return (
      <div className="mx-auto w-full max-w-[1100px] space-y-4 p-4 md:p-8">
        <QueryError
          error={error}
          fallback="Couldn't load the organization dashboard."
          onRetry={() => void refetch()}
        />
        <Button asChild variant="outline">
          <Link href={orgDashboardPath(orgSlug)}>Try again</Link>
        </Button>
      </div>
    );
  }

  return <OrganizationDashboard orgSlug={orgSlug} data={dashboard} />;
}
