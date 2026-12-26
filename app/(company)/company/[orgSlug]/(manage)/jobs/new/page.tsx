"use client";

import { PageSkeleton } from "@/features/organization/components/workspace-ui";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useCreateJob } from "@/features/jobs/api/use-jobs";
import { useJobOptions } from "@/features/jobs/api/use-job-board";
import { assignablePeople } from "@/features/jobs/components/job-menu";
import {
  JobTeamFields,
  type JobTeamValues,
} from "@/features/jobs/components/job-team-fields";
import { useJobErrorToast } from "@/features/jobs/components/use-job-actions";
import { JobRoleFields } from "@/features/jobs/components/job-role-fields";
import { JobCandidatePreview } from "@/features/jobs/components/job-candidate-preview";
import {
  useOrgMembers,
  useOrganization,
  useWorkspace,
} from "@/features/organization/api/use-organization";
import { CompanyProfileRequiredBanner } from "@/features/organization/components/company-profile-required-banner";
import { isCompanyProfileComplete } from "@/features/organization/lib/company-profile";
import {
  WorkspaceSelect,
  useWorkspaceParam,
} from "@/features/organization/components/workspace-select";
import {
  jobPath,
  orgDashboardPath,
  orgJobsPath,
} from "@/features/organization/lib/paths";
import {
  applyWorkspaceFields,
  emptyJobRoleForm,
  formStateToJobInput,
  validateJobRoleForm,
  type JobRoleFormState,
  type WorkspaceFieldDef,
} from "@/features/jobs/lib/role-fields";
import { PdfExtractField } from "@/features/uploads/components/pdf-extract-field";
import { uploadStoredFile } from "@/features/uploads/api/client";
import { cn } from "@/lib/utils";

type LayoutMode = "recruiter" | "candidate" | "both";

const LAYOUT_OPTIONS: Array<{ value: LayoutMode; label: string }> = [
  { value: "recruiter", label: "Recruiter" },
  { value: "candidate", label: "Candidate" },
  { value: "both", label: "Both" },
];

export default function NewJobPage() {
  const params = useParams<{ orgSlug: string }>();
  const orgSlug = params.orgSlug;
  const router = useRouter();
  const {
    workspaces,
    workspace: chosenWorkspace,
    setWorkspaceId,
    isLoading: workspacesLoading,
  } = useWorkspaceParam(orgSlug);
  // With one workspace there is nothing to choose.
  const workspaceId =
    chosenWorkspace?.id ??
    (workspaces.length === 1 ? workspaces[0].id : undefined);
  const { data: workspace } = useWorkspace(orgSlug, workspaceId);
  const { data: organization } = useOrganization(orgSlug);
  const createJob = useCreateJob(orgSlug);

  const showError = useJobErrorToast(orgSlug);
  const { data: options } = useJobOptions(orgSlug);
  const { data: members } = useOrgMembers(orgSlug);
  const people = assignablePeople(members, workspaceId);
  // Publishing decides the stage by itself, so this only offers unpublished ones.
  const draftStages =
    options?.stages.filter((stage) => stage.category === "draft") ?? [];
  const [team, setTeam] = useState<JobTeamValues>({
    stageId: null,
    priority: "none",
    recruiterId: null,
    hiringManagerId: null,
  });
  // Someone picked before the workspace changed may not be in the new one.
  const assigned = (id: string | null) =>
    people.some((person) => person.id === id) ? id : null;

  const [form, setForm] = useState<JobRoleFormState>(emptyJobRoleForm);
  const appliedFields = useRef<WorkspaceFieldDef[]>([]);
  const [sourcePdf, setSourcePdf] = useState<File | null>(null);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>("both");

  useEffect(() => {
    if (!workspace) return;
    const next = Array.isArray(workspace.customJobFields)
      ? (workspace.customJobFields as WorkspaceFieldDef[])
      : [];
    const previous = appliedFields.current;
    appliedFields.current = next;
    setForm((prev) => ({
      ...prev,
      customFields: applyWorkspaceFields(prev.customFields, next, previous),
    }));
  }, [workspace]);

  function patchForm(patch: Partial<JobRoleFormState>) {
    setForm((prev) => ({ ...prev, ...patch }));
  }

  async function handleSubmit(publish: boolean) {
    if (!workspaceId) {
      toast.error("Choose a workspace for this job.");
      return;
    }
    const formError = validateJobRoleForm(form);
    if (formError) {
      toast.error(formError);
      return;
    }
    if (
      publish &&
      organization &&
      !isCompanyProfileComplete(organization)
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
      const job = await createJob.mutateAsync({
        ...formStateToJobInput(form),
        workspaceId,
        status: publish ? "published" : "draft",
        ...(!publish && team.stageId ? { stageId: team.stageId } : {}),
        priority: team.priority,
        recruiterId: assigned(team.recruiterId),
        hiringManagerId: assigned(team.hiringManagerId),
      });
      if (sourcePdf) {
        try {
          await uploadStoredFile({
            kind: "job_source",
            file: sourcePdf,
            jobId: job.id,
          });
        } catch (persistError) {
          toast.error(
            persistError instanceof Error
              ? persistError.message
              : "Job saved, but the source PDF could not be stored",
          );
        }
      }
      toast.success(publish ? "Job published" : "Draft saved");
      router.push(jobPath(orgSlug, job.id));
    } catch (error) {
      showError(error, "Failed to create job");
    }
  }

  if (workspacesLoading) {
    return <PageSkeleton />;
  }

  if (workspaces.length === 0) {
    return (
      <div className="mx-auto w-full max-w-3xl space-y-3 p-4 md:p-8">
        <h1 className="text-h3 text-text-primary">No workspace to post in</h1>
        <p className="text-body-sm text-text-secondary">
          Every job belongs to a workspace, and you aren&apos;t in one yet. Create
          one, or ask an owner or admin to add you.
        </p>
        <Button asChild variant="outline">
          <Link href={orgDashboardPath(orgSlug)}>Go to overview</Link>
        </Button>
      </div>
    );
  }

  const showRecruiter = layoutMode === "recruiter" || layoutMode === "both";
  const showCandidate =
    (layoutMode === "candidate" || layoutMode === "both") && Boolean(organization);
  const profileComplete = organization
    ? isCompanyProfileComplete(organization)
    : true;

  const actions = (
    <div className="flex flex-wrap gap-3">
      <Button
        onClick={() => handleSubmit(false)}
        disabled={createJob.isPending}
        variant="outline"
      >
        Save draft
      </Button>
      <Button
        onClick={() => handleSubmit(true)}
        disabled={createJob.isPending || !profileComplete}
      >
        Publish job
      </Button>
      <Button variant="ghost" asChild>
        <Link href={orgJobsPath(orgSlug, chosenWorkspace?.id)}>Cancel</Link>
      </Button>
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-7xl space-y-8 p-4 md:p-8">
      {organization ? (
        <CompanyProfileRequiredBanner
          orgSlug={orgSlug}
          organization={organization}
        />
      ) : null}

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="font-mono text-xs uppercase tracking-wider text-text-secondary">New job</p>
          <h1 className="text-2xl font-semibold tracking-tight text-text-primary md:text-3xl">Create a role</h1>
          <p className="text-body-sm text-text-secondary">
            Candidates will apply with their Livefolio. Fill in compensation,
            location, and requirements so the public page feels complete.
          </p>
        </div>
        <div
          className="inline-flex rounded-[var(--radius-md)] border border-border-default bg-surface-raised p-1"
          role="group"
          aria-label="Layout view"
        >
          {LAYOUT_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setLayoutMode(option.value)}
              className={cn(
                "rounded-[calc(var(--radius-md)-2px)] px-3 py-1.5 text-sm transition-colors",
                layoutMode === option.value
                  ? "bg-brand-primary text-white"
                  : "text-text-secondary hover:bg-surface-sunken/60 hover:text-text-primary",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </header>

      <div
        className={cn(
          "grid items-start gap-6",
          layoutMode === "both" && "lg:grid-cols-2",
        )}
      >
        {showRecruiter ? (
          <div className="space-y-6 rounded-[var(--radius-lg)] border border-border-default bg-surface-raised p-4 md:p-8">
            {workspaces.length > 1 ? (
              <div className="space-y-2">
                <Label htmlFor="job-workspace">Workspace</Label>
                <WorkspaceSelect
                  id="job-workspace"
                  workspaces={workspaces}
                  value={workspaceId ?? null}
                  onChange={setWorkspaceId}
                  className="w-full sm:w-72"
                />
                <p className="text-xs text-text-muted">
                  People in this workspace can see the job and its applicants.
                </p>
              </div>
            ) : null}
            <section className="grid gap-4 border-b border-border-default pb-6">
              <div>
                <h2 className="text-sm font-semibold text-text-primary">Hiring team</h2>
                <p className="text-xs text-text-muted">
                  Only your team sees this. People you assign are notified.
                </p>
              </div>
              <JobTeamFields
                values={{
                  ...team,
                  recruiterId: assigned(team.recruiterId),
                  hiringManagerId: assigned(team.hiringManagerId),
                }}
                stages={draftStages.length > 1 ? draftStages : []}
                stageLabel="Save draft in"
                people={people}
                onChange={(changes) => setTeam((prev) => ({ ...prev, ...changes }))}
              />
            </section>
            <JobRoleFields
              values={form}
              onChange={patchForm}
              descriptionExtra={
                <PdfExtractField
                  onExtracted={(text, file) => {
                    patchForm({ description: text });
                    setSourcePdf(file);
                  }}
                />
              }
            />
            <div className="border-t border-border-default pt-6">{actions}</div>
          </div>
        ) : null}

        {showCandidate && organization ? (
          <div
            className={cn(
              layoutMode === "candidate" && "mx-auto w-full max-w-3xl space-y-4",
            )}
          >
            <JobCandidatePreview
              form={form}
              organization={organization}
              compact={layoutMode === "both"}
            />
            {layoutMode === "candidate" ? (
              <div className="rounded-[var(--radius-lg)] border border-border-default bg-surface-raised p-4">
                {actions}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}