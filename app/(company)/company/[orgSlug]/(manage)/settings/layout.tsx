import type { ReactNode } from "react";
import { SettingsShell } from "@/features/organization/components/settings-shell";

export default async function SettingsLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  return <SettingsShell orgSlug={orgSlug}>{children}</SettingsShell>;
}
