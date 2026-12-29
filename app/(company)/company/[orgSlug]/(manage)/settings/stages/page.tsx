"use client";

import { useParams } from "next/navigation";
import { JobStagesSettings } from "@/features/jobs/components/job-stages-settings";

export default function JobStagesPage() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  return <JobStagesSettings orgSlug={orgSlug} />;
}
