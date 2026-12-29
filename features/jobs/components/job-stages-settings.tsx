"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useSaveStages,
  useStageSettings,
  type JobStageSetting,
} from "@/features/jobs/api/use-job-board";
import { StatusDot } from "@/features/jobs/components/job-bits";
import { JOB_STATUSES, MAX_JOB_STAGES, type JobStatus } from "@/features/jobs/lib/stages";
import { SettingsHeader } from "@/features/organization/components/settings-shell";
import { ListSkeleton, QueryError } from "@/features/organization/components/workspace-ui";

const TYPE_LABELS: Record<JobStatus, string> = {
  draft: "Not published",
  published: "Live",
  paused: "On hold",
  closed: "Closed",
};

type Row = {
  key: string;
  id?: string;
  name: string;
  category: JobStatus;
  limit: string;
  count: number;
};

type Removed = { id: string; moveTo?: string };

function toRows(stages: JobStageSetting[]): Row[] {
  return stages.map(({ id, name, category, jobLimit, count }) => ({
    key: id,
    id,
    name,
    category,
    limit: jobLimit ? String(jobLimit) : "",
    count,
  }));
}

export function JobStagesSettings({ orgSlug }: { orgSlug: string }) {
  const { data, isLoading, error, refetch } = useStageSettings(orgSlug);
  if (isLoading) return <ListSkeleton rows={5} />;
  if (!data) {
    return (
      <QueryError
        error={error}
        fallback="Couldn't load the stages."
        onRetry={() => void refetch()}
      />
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <SettingsHeader
        title="Job stages"
        description="The columns on your jobs board, in order. Moving a job into a live stage publishes it."
      />
      <StagesForm orgSlug={orgSlug} stages={data.stages} />
    </div>
  );
}

function StagesForm({ orgSlug, stages }: { orgSlug: string; stages: JobStageSetting[] }) {
  const save = useSaveStages(orgSlug);
  const [saved, setSaved] = useState(() => toRows(stages));
  const [rows, setRows] = useState(saved);
  const [removed, setRemoved] = useState<Removed[]>([]);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [moveTo, setMoveTo] = useState("");
  const changed = JSON.stringify(rows) !== JSON.stringify(saved);

  const patch = (key: string, change: Partial<Row>) =>
    setRows((all) => all.map((row) => (row.key === key ? { ...row, ...change } : row)));

  function move(index: number, by: -1 | 1) {
    setRows((all) => {
      const next = [...all];
      [next[index], next[index + by]] = [next[index + by], next[index]];
      return next;
    });
  }

  const alike = (row: Row) =>
    rows.filter((other) => other.key !== row.key && other.category === row.category);
  // Jobs can only move to a stage that is already saved.
  const targets = deleting ? alike(deleting).filter((row) => row.id) : [];

  function remove(row: Row, target?: string) {
    setRows((all) =>
      all
        .filter((item) => item.key !== row.key)
        .map((item) => (item.id === target ? { ...item, count: item.count + row.count } : item)),
    );
    if (row.id) {
      const { id } = row;
      setRemoved((all) => [
        // Jobs already promised to this stage follow along to the new one.
        ...all.map((item) => (item.moveTo === id ? { ...item, moveTo: target } : item)),
        { id, moveTo: target },
      ]);
    }
    setDeleting(null);
  }

  function askRemove(row: Row) {
    if (row.count === 0) return remove(row);
    setMoveTo(alike(row).find((item) => item.id)?.id ?? "");
    setDeleting(row);
  }

  function reset(next: Row[]) {
    setSaved(next);
    setRows(next);
    setRemoved([]);
  }

  async function submit() {
    try {
      const result = await save.mutateAsync({
        stages: rows.map(({ id, name, category, limit }) => ({
          id,
          name,
          category,
          jobLimit: Number(limit) || null,
        })),
        removed,
      });
      reset(toRows(result.stages));
      toast.success("Stages saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save the stages");
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      className="flex flex-col gap-4"
    >
      <div
        className="hidden grid-cols-[minmax(0,1fr)_9rem_5.5rem_6.5rem] gap-2 text-[13px] text-text-secondary sm:grid"
        aria-hidden
      >
        <span>Name</span>
        <span>Type</span>
        <span>Job limit</span>
      </div>
      <ul className="flex flex-col gap-4 sm:-mt-2 sm:gap-2">
        {rows.map((row, index) => {
          const label = row.name.trim() || "New stage";
          const only = alike(row).length === 0;
          return (
            <li
              key={row.key}
              className="grid grid-cols-[minmax(0,1fr)_5.5rem_auto] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_5.5rem_6.5rem]"
            >
              <Input
                aria-label={`Name of stage ${index + 1}`}
                value={row.name}
                required
                maxLength={40}
                placeholder="Stage name"
                className="col-span-3 sm:col-span-1"
                onChange={(event) => patch(row.key, { name: event.target.value })}
              />
              {row.id ? (
                <span className="order-3 flex items-center gap-2 text-sm text-text-secondary sm:order-none sm:px-2">
                  <StatusDot status={row.category} />
                  {TYPE_LABELS[row.category]}
                </span>
              ) : (
                <Select
                  value={row.category}
                  onValueChange={(next) => patch(row.key, { category: next as JobStatus })}
                >
                  <SelectTrigger
                    aria-label={`Type of ${label}`}
                    className="order-3 w-full sm:order-none"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {JOB_STATUSES.map((status) => (
                      <SelectItem key={status} value={status}>
                        <StatusDot status={status} />
                        {TYPE_LABELS[status]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <Input
                type="number"
                min={1}
                max={999}
                aria-label={`Job limit of ${label}`}
                value={row.limit}
                placeholder="No limit"
                className="order-4 sm:order-none"
                onChange={(event) => patch(row.key, { limit: event.target.value })}
              />
              <div className="order-5 flex justify-end sm:order-none">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={index === 0}
                  aria-label={`Move ${label} up`}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={index === rows.length - 1}
                  aria-label={`Move ${label} down`}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown aria-hidden />
                </Button>
                <span title={only ? "Keep at least one stage of each type" : undefined}>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={only}
                    aria-label={`Delete ${label}`}
                    onClick={() => askRemove(row)}
                  >
                    <X aria-hidden />
                  </Button>
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        disabled={rows.length >= MAX_JOB_STAGES}
        onClick={() =>
          setRows((all) => [
            ...all,
            { key: crypto.randomUUID(), name: "", category: "draft", limit: "", count: 0 },
          ])
        }
      >
        <Plus data-icon="inline-start" aria-hidden />
        Add stage
      </Button>
      <p className="text-[13px] text-text-secondary">
        Going over a job limit shows a warning on the board. It never blocks a move.
      </p>
      <div className="flex items-center gap-2">
        <Button type="submit" disabled={!changed || save.isPending}>
          {save.isPending ? "Saving…" : "Save changes"}
        </Button>
        {changed ? (
          <Button
            type="button"
            variant="ghost"
            disabled={save.isPending}
            onClick={() => reset(saved)}
          >
            Discard changes
          </Button>
        ) : null}
      </div>

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {targets.length === 0
                ? "Save your new stage first, so the jobs here have somewhere to go."
                : `${deleting?.count} ${deleting?.count === 1 ? "job is" : "jobs are"} in this stage. Choose where to move ${deleting?.count === 1 ? "it" : "them"}.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {targets.length > 0 ? (
            <Select value={moveTo} onValueChange={setMoveTo}>
              <SelectTrigger aria-label="Move jobs to" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {targets.map((row) => (
                  <SelectItem key={row.key} value={row.id!}>
                    {row.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            {targets.length > 0 ? (
              <AlertDialogAction onClick={() => deleting && remove(deleting, moveTo)}>
                Move and delete
              </AlertDialogAction>
            ) : null}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
