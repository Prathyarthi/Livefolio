"use client";

import { useParams } from "next/navigation";
import { AgentEditor } from "@/features/agents/components/agent-editor";

export default function EditAgentPage() {
  const { orgSlug, agentId } = useParams<{ orgSlug: string; agentId: string }>();
  return <AgentEditor orgSlug={orgSlug} id={agentId} />;
}
