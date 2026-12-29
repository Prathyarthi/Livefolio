"use client";

import { useState } from "react";
import { toast } from "sonner";
import { BrandButton, Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { Person } from "@/features/jobs/api/use-job-board";
import { PRIORITY_LABELS, PersonAvatar, PriorityIcon } from "@/features/jobs/components/job-bits";
import { JOB_PRIORITIES, type JobPriority } from "@/features/jobs/lib/stages";
import {
  useCreateTask,
  useDeleteTask,
  useUpdateTask,
  type Task,
} from "@/features/tasks/api/use-tasks";
import { TASK_STATUSES, TASK_STATUS_LABELS, type TaskStatus } from "@/features/tasks/lib/tasks";

const NOBODY = "__nobody";

/** Adds a task to a job, or shows one that exists. */
export function TaskDialog({
  orgSlug,
  jobId,
  task,
  status = "todo",
  people,
  onClose,
}: {
  orgSlug: string;
  jobId: string;
  /** Leave out to add a new one. */
  task?: Task;
  /** Column a new task starts in. */
  status?: TaskStatus;
  people: readonly Person[];
  onClose: () => void;
}) {
  const createTask = useCreateTask(orgSlug);
  const updateTask = useUpdateTask(orgSlug);
  const deleteTask = useDeleteTask(orgSlug);
  const [form, setForm] = useState({
    title: task?.title ?? "",
    description: task?.description ?? "",
    status: task?.status ?? status,
    priority: task?.priority ?? ("none" as JobPriority),
    dueDate: task?.dueDate?.slice(0, 10) ?? "",
    assigneeId: task?.assignee?.id ?? null,
  });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const readOnly = task ? !task.canEdit : false;
  const pending = createTask.isPending || updateTask.isPending || deleteTask.isPending;
  // Someone who lost access stays listed while the task is still theirs.
  const choices =
    task?.assignee && !people.some((person) => person.id === task.assignee?.id)
      ? [task.assignee, ...people]
      : people;

  function patch(changes: Partial<typeof form>) {
    setForm((current) => ({ ...current, ...changes }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!form.title.trim() || readOnly) return;
    const input = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      status: form.status,
      priority: form.priority,
      dueDate: form.dueDate || null,
      assigneeId: form.assigneeId,
    };
    try {
      if (task) await updateTask.mutateAsync({ id: task.id, changes: input });
      else await createTask.mutateAsync({ ...input, jobId });
      toast.success(task ? "Task saved" : "Task added");
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The task was not saved");
    }
  }

  async function remove() {
    if (!task) return;
    try {
      await deleteTask.mutateAsync(task.id);
      toast.success("Task deleted");
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The task was not deleted");
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle>{task ? (readOnly ? "Task" : "Edit task") : "New task"}</DialogTitle>
            <DialogDescription>
              {readOnly
                ? "Only the person who added it, whoever it's assigned to, or a recruiter can change it."
                : "Everyone in this workspace can see it. The person you assign is notified."}
            </DialogDescription>
          </DialogHeader>
          <fieldset disabled={readOnly} className="grid min-w-0 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="task-title">Title</Label>
              <Input
                id="task-title"
                value={form.title}
                onChange={(event) => patch({ title: event.target.value })}
                maxLength={200}
                autoFocus={!task}
                placeholder="Agree the interview panel"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="task-description">Details</Label>
              <Textarea
                id="task-description"
                value={form.description}
                onChange={(event) => patch({ description: event.target.value })}
                maxLength={10000}
                rows={3}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid min-w-0 gap-2">
                <Label htmlFor="task-assignee">Assigned to</Label>
                <Select
                  value={form.assigneeId ?? NOBODY}
                  onValueChange={(value) =>
                    patch({ assigneeId: value === NOBODY ? null : value })
                  }
                  disabled={readOnly}
                >
                  <SelectTrigger id="task-assignee" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NOBODY}>Nobody yet</SelectItem>
                    {choices.map((person) => (
                      <SelectItem key={person.id} value={person.id}>
                        <PersonAvatar person={person} />
                        {person.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid min-w-0 gap-2">
                <Label htmlFor="task-due">Due</Label>
                <Input
                  id="task-due"
                  type="date"
                  value={form.dueDate}
                  onChange={(event) => patch({ dueDate: event.target.value })}
                />
              </div>
              <div className="grid min-w-0 gap-2">
                <Label htmlFor="task-status">Status</Label>
                <Select
                  value={form.status}
                  onValueChange={(value) => patch({ status: value as TaskStatus })}
                  disabled={readOnly}
                >
                  <SelectTrigger id="task-status" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TASK_STATUSES.map((value) => (
                      <SelectItem key={value} value={value}>
                        {TASK_STATUS_LABELS[value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid min-w-0 gap-2">
                <Label htmlFor="task-priority">Priority</Label>
                <Select
                  value={form.priority}
                  onValueChange={(value) => patch({ priority: value as JobPriority })}
                  disabled={readOnly}
                >
                  <SelectTrigger id="task-priority" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {JOB_PRIORITIES.map((priority) => (
                      <SelectItem key={priority} value={priority}>
                        <PriorityIcon priority={priority} />
                        {PRIORITY_LABELS[priority]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </fieldset>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {task?.canDelete ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="mr-auto text-danger hover:text-danger"
                disabled={pending}
                onClick={() => (confirmDelete ? void remove() : setConfirmDelete(true))}
              >
                {confirmDelete ? "Delete for good" : "Delete"}
              </Button>
            ) : null}
            <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={pending}>
              {readOnly ? "Close" : "Cancel"}
            </Button>
            {readOnly ? null : (
              <BrandButton type="submit" disabled={!form.title.trim() || pending}>
                {task ? "Save task" : "Add task"}
              </BrandButton>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
