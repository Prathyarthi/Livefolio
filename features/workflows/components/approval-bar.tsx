"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BrandButton, Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { refreshJobs, type JobStage } from "@/features/jobs/api/use-job-board";
import { formatRelativeTime } from "@/features/notifications/lib/time";
import {
  isBusy,
  useJobWorkflows,
  useWorkflowAction,
  type PendingApproval,
  type WorkflowRun,
} from "@/features/workflows/api/use-workflows";
import { describeNextStep } from "@/features/workflows/lib/describe";

/** Approvals this job is waiting for. Shown above every tab of the job. */
export function ApprovalBars({
  orgSlug,
  jobId,
  stages,
}: {
  orgSlug: string;
  jobId: string;
  stages: JobStage[];
}) {
  const queryClient = useQueryClient();
  const { data } = useJobWorkflows(orgSlug, jobId);

  // A workflow changes the job after the request that started it, so load the
  // job again once the workflow has come to rest.
  const busy = isBusy(data?.runs);
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busy) void refreshJobs(queryClient, orgSlug);
    wasBusy.current = busy;
  }, [busy, queryClient, orgSlug]);

  const waiting =
    data?.runs.flatMap((run) => run.approvals.map((approval) => ({ run, approval }))) ?? [];
  if (waiting.length === 0) return null;
  return (
    <div className="border-b border-border-default bg-surface-sunken">
      <ul className="mx-auto w-full max-w-[1200px] divide-y divide-border-default px-4 md:px-8">
        {waiting.map(({ run, approval }) => (
          <ApprovalBar
            key={approval.id}
            orgSlug={orgSlug}
            run={run}
            approval={approval}
            stages={stages}
          />
        ))}
      </ul>
    </div>
  );
}

function ApprovalBar({
  orgSlug,
  run,
  approval,
  stages,
}: {
  orgSlug: string;
  run: WorkflowRun;
  approval: PendingApproval;
  stages: JobStage[];
}) {
  const action = useWorkflowAction(orgSlug);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const next = describeNextStep(run.definition, run.stepIndex, stages);

  async function decide(approve: boolean) {
    try {
      await action.mutateAsync({
        type: "decide",
        id: approval.id,
        approve,
        note: approve ? undefined : note,
      });
      setRejecting(false);
      toast.success(approve ? "Approved" : "Rejected");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't send your answer");
    }
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0 text-sm">
        <p className="font-medium text-text-primary">
          Waiting for {approval.approver?.name ?? "an owner or admin"} to approve this job
        </p>
        <p className="text-[13px] text-text-secondary">
          {[`${run.workflow.name}, asked ${formatRelativeTime(approval.createdAt)}.`, next]
            .filter(Boolean)
            .join(" ")}
        </p>
      </div>
      {approval.canDecide ? (
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={action.isPending}
            onClick={() => setRejecting(true)}
          >
            Reject
          </Button>
          <BrandButton size="sm" disabled={action.isPending} onClick={() => void decide(true)}>
            Approve
          </BrandButton>
        </div>
      ) : null}
      <Dialog open={rejecting} onOpenChange={setRejecting}>
        <DialogContent>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void decide(false);
            }}
          >
            <DialogHeader>
              <DialogTitle>Reject this job?</DialogTitle>
              <DialogDescription>
                The recruiter is told, and your note is added to the job&apos;s activity.
              </DialogDescription>
            </DialogHeader>
            <Field>
              <FieldLabel htmlFor="reject-note">What needs to change</FieldLabel>
              <Textarea
                id="reject-note"
                value={note}
                maxLength={1000}
                rows={3}
                placeholder="Optional"
                onChange={(event) => setNote(event.target.value)}
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setRejecting(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={action.isPending}>
                {action.isPending ? "Rejecting…" : "Reject job"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </li>
  );
}
