"use client";

import { useParams } from "next/navigation";
import { WorkflowEditor } from "@/features/workflows/components/workflow-editor";

export default function NewWorkflowPage() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  return <WorkflowEditor orgSlug={orgSlug} id={null} />;
}
