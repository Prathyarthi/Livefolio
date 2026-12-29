"use client";

import { useParams } from "next/navigation";
import { AgentPage } from "@/features/agents/components/agent-page";

export default function Page() {
  const { orgSlug, agentId } = useParams<{ orgSlug: string; agentId: string }>();
  return <AgentPage orgSlug={orgSlug} id={agentId} />;
}
