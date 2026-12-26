import type { ReactNode } from "react";
import { JobWorkspaceShell } from "@/features/jobs/components/workspace/job-workspace-shell";

export default async function JobLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ orgSlug: string; jobId: string }>;
}) {
  const { orgSlug, jobId } = await params;
  return (
    <JobWorkspaceShell orgSlug={orgSlug} jobId={jobId}>
      {children}
    </JobWorkspaceShell>
  );
}
