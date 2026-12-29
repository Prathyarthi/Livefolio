"use client";

import { useParams } from "next/navigation";
import { AgentEditor } from "@/features/agents/components/agent-editor";

export default function NewAgentPage() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  return <AgentEditor orgSlug={orgSlug} id={null} />;
}
