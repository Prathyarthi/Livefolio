"use client";

import { useParams } from "next/navigation";
import { WorkflowEditor } from "@/features/workflows/components/workflow-editor";

export default function WorkflowPage() {
  const { orgSlug, workflowId } = useParams<{ orgSlug: string; workflowId: string }>();
  return <WorkflowEditor orgSlug={orgSlug} id={workflowId} />;
}
