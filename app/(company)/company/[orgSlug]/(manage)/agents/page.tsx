"use client";

import { useParams } from "next/navigation";
import { AgentsPage } from "@/features/agents/components/agents-page";

export default function Page() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  return <AgentsPage orgSlug={orgSlug} />;
}
