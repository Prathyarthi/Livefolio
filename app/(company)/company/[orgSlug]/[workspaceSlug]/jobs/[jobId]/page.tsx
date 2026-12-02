"use client";

import { JobStatusBadge, PageSkeleton } from "@/features/organization/components/workspace-ui";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { ExternalLink, Copy } from "lucide-react";
import {
  useOrganization,
  useWorkspace,
} from "@/features/organization/api/use-organization";
import { CompanyProfileRequiredBanner } from "@/features/organization/components/company-profile-required-banner";
import { isCompanyProfileComplete } from "@/features/organization/lib/company-profile";
import { Button } from "@/components/ui/button";
import {
  useDeleteJob,
  useJob,
  useUpdateJob,
} from "@/features/jobs/api/use-jobs";
import { RichText } from "@/components/rich-text";
import { JobHighlights, JobPerkPills } from "@/features/jobs/components/job-highlights";
import { JobRoleFields } from "@/features/jobs/components/job-role-fields";
import {
  JobRequirementCard,
  JobTextSection,
} from "@/features/jobs/components/job-text-section";
import {
  formStateToJobInput,
  jobToFormState,
  validateJobRoleForm,
  type JobRoleFormState,
} from "@/features/jobs/lib/role-fields";
import { JOB_STATUS_LABELS } from "@/features/jobs/constants/labels";
import { getAppOrigin } from "@/lib/domain";

export default function ManageJobPage() {
  const params = useParams<{ orgSlug: string; workspaceSlug: string; jobId: string }>();
  const orgSlug = params.orgSlug;
  const workspaceSlug = params.workspaceSlug;
  const jobId = params.jobId;
  const router = useRouter();
  const { data: job, isLoading, error } = useJob(jobId);
  const { data: workspace } = useWorkspace(orgSlug, workspaceSlug);
  const { data: organization } = useOrganization(orgSlug);
  const updateJob = useUpdateJob(orgSlug);
  const deleteJob = useDeleteJob(orgSlug);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<JobRoleFormState | null>(null);
  const profileComplete = organization
    ? isCompanyProfileComplete(organization)
    : true;

  useEffect(() => {
    if (job) {
      const state = jobToFormState(job);
      if (workspace && Array.isArray(workspace.customJobFields)) {
        const existingLabels = new Set(
          state.customFields.map((f) => f.label.toLowerCase()),
        );
        for (const def of workspace.customJobFields as any[]) {
          if (def.label && !existingLabels.has(def.label.toLowerCase())) {
            state.customFields.push({
              id: crypto.randomUUID(),
              label: def.label,
              value: "",
            });
          }
        }
      }
      setForm(state);
    }
  }, [job, workspace]);

  if (isLoading) {
    return (
      <PageSkeleton />
    );
  }

  if (error || !job) {
    return (
      <div className="p-8">
        <h1 className="text-h3">Job not found</h1>
        <Button asChild className="mt-4">
          <Link href={`/company/${orgSlug}/${workspaceSlug}/jobs`}>Back to jobs</Link>
        </Button>
      </div>
    );
  }

  const publicUrl = `${getAppOrigin()}/jobs/${job.slug}`;
  const required = job.requirements.filter((r) => r.type === "required");
  const preferred = job.requirements.filter((r) => r.type === "preferred");

  async function setStatus(
    status: "draft" | "published" | "paused" | "closed",
  ) {
    if (
      (status === "published" || status === "paused") &&
      organization &&
      !isCompanyProfileComplete(organization) &&
      job?.status !== "published" &&
      job?.status !== "paused"
    ) {
      toast.error(
        "Finish company details in settings before publishing a job.",
        {
          action: {
            label: "Settings",
            onClick: () => router.push(`/company/${orgSlug}/settings`),
          },
        },
      );
      return;
    }
    try {
      await updateJob.mutateAsync({ id: jobId, data: { status } });
      toast.success(`Job ${JOB_STATUS_LABELS[status]?.toLowerCase() ?? status}`);
    } catch (err) {
      const upgradeRequired =
        err &&
        typeof err === "object" &&
        "upgradeRequired" in err &&
        (err as { upgradeRequired?: unknown }).upgradeRequired === true;
      const profileIncomplete =
        err instanceof Error &&
        err.message.toLowerCase().includes("company settings");
      toast.error(
        err instanceof Error ? err.message : "Update failed",
        upgradeRequired
          ? {
              action: {
                label: "Upgrade",
                onClick: () => router.push(`/company/${orgSlug}/billing`),
              },
            }
          : profileIncomplete
            ? {
                action: {
                  label: "Settings",
                  onClick: () => router.push(`/company/${orgSlug}/settings`),
                },
              }
            : undefined,
      );
    }
  }

  async function handleDelete() {
    if (!confirm("Delete this draft job?")) return;
    try {
      await deleteJob.mutateAsync(jobId);
      toast.success("Draft deleted");
      router.push(`/company/${orgSlug}/${workspaceSlug}/jobs`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  }

  async function handleSaveEdits() {
    if (!form) return;
    const formError = validateJobRoleForm(form);
    if (formError) {
      toast.error(formError);
      return;
    }
    try {
      await updateJob.mutateAsync({
        id: jobId,
        data: formStateToJobInput(form),
      });
      toast.success("Job details saved");
      setEditing(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save job");
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1200px] space-y-8 p-4 md:p-8">
      <Button variant="ghost" size="sm" asChild className="-ml-2">
        <Link href={`/company/${orgSlug}/${workspaceSlug}/jobs`}>← Back to jobs</Link>
      </Button>
      {organization &&
      job.status !== "published" &&
      job.status !== "paused" ? (
        <CompanyProfileRequiredBanner
          orgSlug={orgSlug}
          organization={organization}
        />
      ) : null}
      <header className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <JobStatusBadge status={job.status} label={JOB_STATUS_LABELS[job.status] ?? job.status} />
          <span className="text-body-sm text-text-secondary">
            {job._count?.applications ?? 0} applicants
          </span>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-text-primary md:text-3xl">
          <RichText as="span" text={job.title} />
        </h1>
        <JobPerkPills job={job} />
      </header>

      <JobHighlights job={job} />

      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link href={`/company/${orgSlug}/${workspaceSlug}/jobs/${jobId}/applicants`}>
            View applicants ({job._count?.applications ?? 0})
          </Link>
        </Button>
        {job.status !== "published" && (
          <Button
            onClick={() => setStatus("published")}
            disabled={
              updateJob.isPending ||
              (!profileComplete &&
                job.status !== "published" &&
                job.status !== "paused")
            }
          >
            Publish
          </Button>
        )}
        {job.status === "published" && (
          <Button
            variant="outline"
            onClick={() => setStatus("paused")}
            disabled={updateJob.isPending}
          >
            Pause
          </Button>
        )}
        {job.status === "paused" && (
          <Button
            onClick={() => setStatus("published")}
            disabled={updateJob.isPending || !profileComplete}
          >
            Resume
          </Button>
        )}
        {job.status !== "closed" && job.status !== "draft" && (
          <Button
            variant="outline"
            onClick={() => setStatus("closed")}
            disabled={updateJob.isPending}
          >
            Close
          </Button>
        )}
        {(job.status === "published" || job.status === "paused") && (
          <Button variant="outline" asChild>
            <Link href={`/jobs/${job.slug}`} target="_blank">
              <ExternalLink className="h-4 w-4" />
              View public page
            </Link>
          </Button>
        )}
        <Button
          variant="outline"
          onClick={() => {
            setForm(jobToFormState(job));
            setEditing((open) => !open);
          }}
        >
          {editing ? "Cancel edit" : "Edit details"}
        </Button>
        {job.status === "draft" && (
          <Button
            variant="destructive"
            onClick={handleDelete}
            disabled={deleteJob.isPending}
          >
            Delete draft
          </Button>
        )}
      </div>

      {(job.status === "published" || job.status === "paused") && (
        <div className="rounded-[var(--radius-lg)] border border-border-default bg-surface-raised p-4 md:p-6">
          <p className="text-label uppercase text-text-secondary">
            Shareable job link
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="truncate text-mono text-sm text-text-primary">
              {publicUrl}
            </code>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                await navigator.clipboard.writeText(publicUrl);
                toast.success("Link copied");
              }}
            >
              <Copy className="h-3.5 w-3.5" />
              Copy
            </Button>
          </div>
        </div>
      )}

      {editing && form ? (
        <div className="space-y-6 rounded-[var(--radius-lg)] border border-border-default bg-surface-raised p-4 md:p-8">
          <JobRoleFields
            values={form}
            onChange={(patch) => setForm((prev) => (prev ? { ...prev, ...patch } : prev))}
          />
          <div className="flex flex-wrap gap-2 border-t border-border-default pt-6">
            <Button onClick={() => void handleSaveEdits()} disabled={updateJob.isPending}>
              Save details
            </Button>
            <Button variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <JobTextSection title="Description" body={job.description} />
          <JobTextSection title="Responsibilities" body={job.responsibilities} />
          <JobTextSection title="Qualifications" body={job.qualifications} />
          <JobTextSection title="Benefits" body={job.benefits} />
          {(required.length > 0 || preferred.length > 0) && (
            <section className="grid gap-6 sm:grid-cols-2">
              <JobRequirementCard title="Required" items={required.map((r) => r.label)} />
              <JobRequirementCard title="Preferred" items={preferred.map((r) => r.label)} />
            </section>
          )}
        </div>
      )}

      <p className="text-body-sm text-text-muted">
        Open the applicant pool to move candidates through the pipeline, shortlist,
        and add private notes.
      </p>
    </div>
  );
}
