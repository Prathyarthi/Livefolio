"use client";

import { createContext, useContext } from "react";
import type { JobChanges, JobStage, Person } from "@/features/jobs/api/use-job-board";
import type { Job } from "@/features/jobs/api/use-jobs";

export type JobWorkspace = {
  orgSlug: string;
  job: Job;
  stages: JobStage[];
  /** People who can be given this job or its tasks. */
  people: Person[];
  canManage: boolean;
  /** Asks before publishing, reports failures, resolves false if not done. */
  change: (changes: JobChanges) => Promise<boolean>;
};

const JobWorkspaceContext = createContext<JobWorkspace | null>(null);

export const JobWorkspaceProvider = JobWorkspaceContext.Provider;

/** The job whose tab is open. The layout loads it once for every tab. */
export function useJobWorkspace(): JobWorkspace {
  const value = useContext(JobWorkspaceContext);
  if (!value) throw new Error("useJobWorkspace needs the job layout around it");
  return value;
}
