"use client";

import { useOrganization } from "@/features/organization/api/use-organization";
import { OrgBrandingImageField } from "@/features/organization/components/org-branding-field";
import { SettingsHeader } from "@/features/organization/components/settings-shell";
import { CompanyVerificationSection } from "@/features/verification/components/company-verification-section";

export function BrandingSettings({ orgSlug }: { orgSlug: string }) {
  const { data: org } = useOrganization(orgSlug);
  if (!org) return null;
  return (
    <div className="flex flex-col gap-8">
      <SettingsHeader
        title="Branding"
        description="Your logo and banner appear on the public company page and job listings. Uploads are saved right away."
      />
      <OrgBrandingImageField
        orgSlug={orgSlug}
        orgId={org.id}
        kind="org_logo"
        imageUrl={org.logoUrl ?? ""}
      />
      <OrgBrandingImageField
        orgSlug={orgSlug}
        orgId={org.id}
        kind="org_banner"
        imageUrl={org.bannerUrl ?? ""}
      />
      <CompanyVerificationSection
        orgSlug={orgSlug}
        websiteUrl={org.websiteUrl}
        verified={org.verified === true}
      />
    </div>
  );
}
