"use client";

import { useCallback, useState, type ReactNode } from "react";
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
} from "@/components/ui/alert-dialog";
import {
  useBulkChangeJobs,
  useChangeJob,
  type JobCard,
  type JobChanges,
  type JobStage,
} from "@/features/jobs/api/use-job-board";
import { jobPath, orgPath } from "@/features/organization/lib/paths";
import { ApiRequestError } from "@/lib/api-request";
import { stripRichTextToPlain } from "@/lib/rich-text";

type ChangeableJob = Pick<JobCard, "id" | "title" | "status">;

/** Shows a failed job change with a link to where it can be fixed. */
export function useJobErrorToast(orgSlug: string) {
  const router = useRouter();
  return useCallback(
    (error: unknown, fallback = "Something went wrong. Try again.", jobId?: string) => {
      const message = error instanceof Error ? error.message : fallback;
      const go = (label: string, href: string) => ({
        action: { label, onClick: () => router.push(href) },
      });
      if (error instanceof ApiRequestError && error.upgradeRequired) {
        toast.error(
          message,
          go("Upgrade", orgPath(error.upgradeOrgSlug ?? orgSlug, "billing")),
        );
      } else if (message.toLowerCase().includes("company settings")) {
        toast.error(message, go("Settings", orgPath(orgSlug, "settings")));
      } else if (jobId && message.endsWith("before publishing this job.")) {
        toast.error(message, go("Edit job", `${jobPath(orgSlug, jobId)}/edit`));
      } else {
        toast.error(message);
      }
    },
    [orgSlug, router],
  );
}

/**
 * Changes to where a job is and who runs it. Anything that would put a job in
 * front of candidates asks first. Render `dialog` once on the page.
 */
export function useJobActions(orgSlug: string, stages: readonly JobStage[]) {
  const changeJob = useChangeJob(orgSlug);
  const bulkChange = useBulkChangeJobs(orgSlug);
  const showError = useJobErrorToast(orgSlug);
  const [question, setQuestion] = useState<{
    jobs: ChangeableJob[];
    answer: (yes: boolean) => void;
  } | null>(null);

  function goesLive(jobs: ChangeableJob[], changes: JobChanges) {
    const status =
      changes.status ?? stages.find((stage) => stage.id === changes.stageId)?.category;
    return status === "published" ? jobs.filter((job) => job.status !== "published") : [];
  }

  async function confirmed(jobs: ChangeableJob[], changes: JobChanges) {
    const publishing = goesLive(jobs, changes);
    if (publishing.length === 0) return true;
    return new Promise<boolean>((resolve) => {
      setQuestion({
        jobs: publishing,
        answer: (yes) => {
          setQuestion(null);
          resolve(yes);
        },
      });
    });
  }

  /** Resolves false when nothing changed. Failures are already shown. */
  async function change(job: ChangeableJob, changes: JobChanges): Promise<boolean> {
    if (!(await confirmed([job], changes))) return false;
    try {
      await changeJob.mutateAsync({ id: job.id, changes });
      return true;
    } catch (error) {
      showError(error, undefined, job.id);
      return false;
    }
  }

  async function changeMany(
    jobs: ChangeableJob[],
    changes: Omit<JobChanges, "afterId">,
  ): Promise<boolean> {
    if (!(await confirmed(jobs, changes))) return false;
    try {
      const result = await bulkChange.mutateAsync({
        jobIds: jobs.map((job) => job.id),
        changes,
      });
      if (result.updated > 0) {
        toast.success(`${result.updated} ${result.updated === 1 ? "job" : "jobs"} updated`);
      }
      if (result.failed.length > 0) {
        const [first] = result.failed;
        toast.error(
          result.failed.length === 1 && first.title
            ? `${stripRichTextToPlain(first.title)} was not updated`
            : `${result.failed.length} jobs were not updated`,
          {
            description: [...new Set(result.failed.map((item) => item.error))].join(" "),
          },
        );
      }
      return result.failed.length === 0;
    } catch (error) {
      showError(error);
      return false;
    }
  }

  const one = question?.jobs.length === 1 ? question.jobs[0] : null;
  const dialog: ReactNode = (
    <AlertDialog
      open={question !== null}
      onOpenChange={(open) => {
        if (!open) question?.answer(false);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {one
              ? `Publish ${stripRichTextToPlain(one.title)}?`
              : `Publish ${question?.jobs.length ?? 0} jobs?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {one
              ? "The job page becomes public and candidates can apply."
              : "Their job pages become public and candidates can apply."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => question?.answer(true)}>
            Publish
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { change, changeMany, dialog, isPending: bulkChange.isPending };
}
