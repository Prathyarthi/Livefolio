import { CompanyTeamSection } from "@/features/organization/components/company-team-section";

export default async function Page({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  return <CompanyTeamSection orgSlug={orgSlug} />;
}
