import { CompanyDetailsSettings } from "@/features/organization/components/company-details-settings";

export default async function Page({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  return <CompanyDetailsSettings orgSlug={orgSlug} />;
}
