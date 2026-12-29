import { BrandingSettings } from "@/features/organization/components/branding-settings";

export default async function Page({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  return <BrandingSettings orgSlug={orgSlug} />;
}
