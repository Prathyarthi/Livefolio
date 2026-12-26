"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useDeleteJob, useUpdateJob, type Job } from "@/features/jobs/api/use-jobs";
import { JobCandidatePreview } from "@/features/jobs/components/job-candidate-preview";
import { JobRoleFields } from "@/features/jobs/components/job-role-fields";
import { JobTeamFields } from "@/features/jobs/components/job-team-fields";
import { useJobErrorToast } from "@/features/jobs/components/use-job-actions";
import { useJobWorkspace } from "@/features/jobs/components/workspace/job-context";
import {
  applyWorkspaceFields,
  formStateToJobInput,
  jobToFormState,
  validateJobRoleForm,
  type WorkspaceFieldDef,
} from "@/features/jobs/lib/role-fields";
import { useWorkspace } from "@/features/organization/api/use-organization";
import { orgJobsPath } from "@/features/organization/lib/paths";

export function JobEditTab() {
  const { orgSlug, job, stages, people, canManage, change } = useJobWorkspace();
  const workspace = useWorkspace(orgSlug, job.workspaceId);

  if (!canManage) {
    return (
      <p className="mx-auto w-full max-w-[1200px] p-4 text-sm text-text-secondary md:p-8">
        Only recruiters, admins and owners can change a job.
      </p>
    );
  }

  return (
    // The preview takes the second column on wide screens, beside every section.
    <div className="mx-auto grid w-full max-w-[1200px] items-start gap-x-12 gap-y-10 p-4 pb-12 md:p-8 xl:grid-cols-[minmax(0,1fr)_26rem]">
      <Section
        title="Hiring team"
        text="Only your team sees this. Changes here are saved right away."
      >
        <JobTeamFields
          values={{
            stageId: job.stageId,
            priority: job.priority,
            recruiterId: job.recruiter?.id ?? null,
            hiringManagerId: job.hiringManager?.id ?? null,
          }}
          stages={stages}
          people={people}
          onChange={({ stageId, ...changes }) =>
            void change({ ...changes, ...(stageId ? { stageId } : {}) })
          }
        />
      </Section>
      {workspace.isLoading ? (
        <Skeleton className="h-96 w-full" />
      ) : (
        <DetailsForm
          // A different job starts a fresh form. The same job being refreshed
          // in the background must not undo what is being typed.
          key={job.id}
          orgSlug={orgSlug}
          job={job}
          workspaceFields={
            Array.isArray(workspace.data?.customJobFields)
              ? (workspace.data.customJobFields as WorkspaceFieldDef[])
              : []
          }
        />
      )}
      {job.status === "draft" ? <DeleteDraft orgSlug={orgSlug} job={job} /> : null}
    </div>
  );
}

function Section({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-5 border-t border-border-default pt-8 first:border-t-0 first:pt-0 xl:col-start-1">
      <div>
        <h2 className="text-base font-semibold text-text-primary">{title}</h2>
        <p className="text-sm text-text-secondary">{text}</p>
      </div>
      {children}
    </section>
  );
}

function DetailsForm({
  orgSlug,
  job,
  workspaceFields,
}: {
  orgSlug: string;
  job: Job;
  workspaceFields: WorkspaceFieldDef[];
}) {
  const updateJob = useUpdateJob(orgSlug);
  const showError = useJobErrorToast(orgSlug);
  const [form, setForm] = useState(() => {
    const state = jobToFormState(job);
    return {
      ...state,
      customFields: applyWorkspaceFields(state.customFields, workspaceFields),
    };
  });
  const [saved, setSaved] = useState(form);
  const changed = JSON.stringify(form) !== JSON.stringify(saved);

  async function save() {
    const problem = validateJobRoleForm(form);
    if (problem) {
      toast.error(problem);
      return;
    }
    const sent = form;
    try {
      await updateJob.mutateAsync({ id: job.id, data: formStateToJobInput(sent) });
      setSaved(sent);
      toast.success("Job details saved");
    } catch (error) {
      showError(error, "Failed to save job");
    }
  }

  return (
    <>
      <Section
        title="Job details"
        text={
          job.status === "published"
            ? "This job is live, so saved changes show on its public page."
            : "Shown on the public job page once it's published."
        }
      >
        <JobRoleFields
          values={form}
          onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
        />
        <div className="sticky bottom-0 -mx-1 mt-3 flex items-center gap-2 border-t border-border-default bg-surface-base px-1 py-3">
          <Button size="sm" onClick={() => void save()} disabled={!changed || updateJob.isPending}>
            {updateJob.isPending ? "Saving…" : "Save details"}
          </Button>
          {changed ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setForm(saved)}
              disabled={updateJob.isPending}
            >
              Discard changes
            </Button>
          ) : null}
        </div>
      </Section>
      <div className="sticky top-6 hidden max-h-[calc(100svh-3rem)] overflow-y-auto xl:col-start-2 xl:row-span-3 xl:row-start-1 xl:block">
        <JobCandidatePreview form={form} organization={job.organization} />
      </div>
    </>
  );
}

function DeleteDraft({ orgSlug, job }: { orgSlug: string; job: Job }) {
  const router = useRouter();
  const deleteJob = useDeleteJob(orgSlug);

  async function remove() {
    try {
      await deleteJob.mutateAsync(job.id);
      toast.success("Draft deleted");
      router.push(orgJobsPath(orgSlug));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The draft was not deleted");
    }
  }

  return (
    <Section
      title="Delete this draft"
      text="Drafts can be deleted. Once a job has been published, close it instead."
    >
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button
            variant="destructive"
            size="sm"
            className="self-start"
            disabled={deleteJob.isPending}
          >
            Delete draft
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this draft?</AlertDialogTitle>
            <AlertDialogDescription>
              The job and its tasks are removed for everyone. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => void remove()}>Delete draft</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Section>
  );
}
