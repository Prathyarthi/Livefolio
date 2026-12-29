"use client";

import { useParams } from "next/navigation";
import { WorkflowsPage } from "@/features/workflows/components/workflows-page";

export default function Page() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  return <WorkflowsPage orgSlug={orgSlug} />;
}
