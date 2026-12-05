"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  companyProfileGapLabels,
  type CompanyProfileFields,
} from "@/features/organization/lib/company-profile";
import { orgPath } from "@/features/organization/lib/paths";

export function CompanyProfileRequiredBanner({
  orgSlug,
  organization,
}: {
  orgSlug: string;
  organization: CompanyProfileFields;
}) {
  const gaps = companyProfileGapLabels(organization);
  if (gaps.length === 0) return null;

  return (
    <div className="rounded-[var(--radius-lg)] border border-border-default bg-surface-raised p-4 md:p-5">
      <p className="text-sm font-medium text-text-primary">
        Finish company details before publishing
      </p>
      <p className="mt-1 text-body-sm text-text-secondary">
        Still needed: {gaps.join(", ")}. You can save drafts now; publishing
        unlocks after these are filled in settings.
      </p>
      <Button variant="outline" size="sm" className="mt-3" asChild>
        <Link href={orgPath(orgSlug, "settings")}>Complete company details</Link>
      </Button>
    </div>
  );
}
