"use client";

import { useParams } from "next/navigation";
import { ReportsPage } from "@/features/reports/components/reports-page";

export default function Page() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  return <ReportsPage orgSlug={orgSlug} />;
}
