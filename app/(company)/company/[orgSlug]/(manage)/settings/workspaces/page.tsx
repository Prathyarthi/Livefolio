import { WorkspacesSection } from "@/features/organization/components/workspaces-section";

export default async function Page({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  return <WorkspacesSection orgSlug={orgSlug} />;
}
