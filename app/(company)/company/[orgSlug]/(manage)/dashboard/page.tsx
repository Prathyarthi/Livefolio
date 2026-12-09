"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useOrganizationDashboard } from "@/features/organization/api/use-organization";
import {
  OrganizationDashboard,
  OrganizationDashboardSkeleton,
} from "@/features/organization/components/organization-dashboard";
import { QueryError } from "@/features/organization/components/workspace-ui";
import { orgDashboardPath } from "@/features/organization/lib/paths";

export default function OrganizationDashboardPage() {
  const params = useParams<{ orgSlug: string }>();
  const orgSlug = params.orgSlug;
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
