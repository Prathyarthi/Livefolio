import { redirect } from "next/navigation";
import { orgDashboardPath } from "@/features/organization/lib/paths";

export default async function OrganizationWorkspacesRedirect({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  redirect(orgDashboardPath(orgSlug));
}
