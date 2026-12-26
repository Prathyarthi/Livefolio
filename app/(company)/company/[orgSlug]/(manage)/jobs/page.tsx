"use client";

import { useParams } from "next/navigation";
import { JobsPage } from "@/features/jobs/components/jobs-page";

export default function CompanyJobsPage() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  return <JobsPage orgSlug={orgSlug} />;
}
