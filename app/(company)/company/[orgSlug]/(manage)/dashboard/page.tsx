"use client";

import { useParams } from "next/navigation";
import { OverviewPage } from "@/features/overview/components/overview-page";

export default function OrganizationOverviewPage() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  return <OverviewPage orgSlug={orgSlug} />;
}
