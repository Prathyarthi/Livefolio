"use client";

import { useParams } from "next/navigation";
import { IntegrationsSettings } from "@/features/integrations/components/integrations-settings";

export default function IntegrationsPage() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  return <IntegrationsSettings orgSlug={orgSlug} />;
}
