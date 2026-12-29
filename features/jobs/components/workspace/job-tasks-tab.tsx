"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { BrandButton, Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Board } from "@/features/board/components/board";
import { PRIORITY_LABELS, PersonAvatar, PriorityIcon } from "@/features/jobs/components/job-bits";
import { useJobWorkspace } from "@/features/jobs/components/workspace/job-context";
import { QueryError } from "@/features/organization/components/workspace-ui";
import { useTasks, useUpdateTask, type Task } from "@/features/tasks/api/use-tasks";
import { TaskDialog } from "@/features/tasks/components/task-dialog";
import {
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  dueState,
  localDay,
  type TaskStatus,
} from "@/features/tasks/lib/tasks";
import { cn } from "@/lib/utils";

export function JobTasksTab() {
  const { orgSlug, job, people } = useJobWorkspace();
  const { data: tasks, isLoading, error, refetch } = useTasks(orgSlug, { jobId: job.id });
  const updateTask = useUpdateTask(orgSlug);
  const [open, setOpen] = useState<{ task?: Task; status?: TaskStatus } | null>(null);

  let content;
  if (isLoading) {
    content = (
      <div className="flex gap-3" aria-busy="true" aria-label="Loading">
        {TASK_STATUSES.map((status) => (
          <Skeleton key={status} className="h-56 w-[17rem] shrink-0" />
        ))}
      </div>
    );
  } else if (!tasks) {
    content = <QueryError error={error} onRetry={() => void refetch()} />;
  } else if (tasks.length === 0) {
    content = (
      <Empty className="border border-border-default">
        <EmptyHeader>
          <EmptyTitle>No tasks for this job</EmptyTitle>
          <EmptyDescription>
            Track what has to happen around the hire, like agreeing the salary band or
            booking the interview panel.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <BrandButton onClick={() => setOpen({})}>Add a task</BrandButton>
        </EmptyContent>
      </Empty>
    );
  } else {
    content = (
      <>
        <div className="flex justify-end">
          <BrandButton onClick={() => setOpen({})}>
            <Plus aria-hidden />
            Add task
          </BrandButton>
        </div>
        <Board<Task>
          label="Tasks by status"
          columns={TASK_STATUSES.map((status) => ({
            id: status,
            name: TASK_STATUS_LABELS[status],
            items: tasks.filter((task) => task.status === status),
            action: (
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={`Add task in ${TASK_STATUS_LABELS[status]}`}
                onClick={() => setOpen({ status })}
              >
                <Plus aria-hidden />
              </Button>
            ),
          }))}
          itemLabel={(task) => task.title}
          canMove={(task) => task.canEdit}
          onMove={async ({ item, toColumnId, afterId }) => {
            try {
              await updateTask.mutateAsync({
                id: item.id,
                changes: {
                  ...(toColumnId === item.status ? {} : { status: toColumnId as TaskStatus }),
                  afterId,
                },
              });
            } catch (failure) {
              toast.error(failure instanceof Error ? failure.message : "The task was not moved");
            }
          }}
          emptyText="No tasks"
          renderCard={(task) => <TaskCard task={task} onOpen={() => setOpen({ task })} />}
        />
      </>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-4 p-4 pb-12 md:p-8">
      {content}
      {open ? (
        <TaskDialog
          key={open.task?.id ?? "new"}
          orgSlug={orgSlug}
          jobId={job.id}
          task={open.task}
          status={open.status}
          people={people}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </div>
  );
}

function TaskCard({ task, onOpen }: { task: Task; onOpen: () => void }) {
  const due = dueState(task, localDay());
  return (
    <article className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-border-default bg-surface-raised p-3 transition-colors hover:border-border-strong">
      <Button
        variant="link"
        size="xs"
        onClick={onOpen}
        className={cn(
          "h-auto justify-start p-0 text-left text-sm! leading-snug whitespace-normal",
          task.status === "done" ? "text-text-muted line-through" : "text-text-primary",
        )}
      >
        {task.title}
      </Button>
      {task.dueDate || task.assignee || task.priority !== "none" ? (
        <div className="flex h-5 items-center gap-2 text-xs text-text-muted">
          {task.priority !== "none" ? (
            <span title={`Priority: ${PRIORITY_LABELS[task.priority]}`}>
              <PriorityIcon priority={task.priority} />
              <span className="sr-only">Priority: {PRIORITY_LABELS[task.priority]}</span>
            </span>
          ) : null}
          {task.dueDate ? (
            <span className={cn(due === "overdue" && "text-danger")}>
              {due === "today"
                ? "Due today"
                : `${due === "overdue" ? "Was due" : "Due"} ${new Date(
                    task.dueDate,
                  ).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    timeZone: "UTC",
                  })}`}
            </span>
          ) : null}
          {task.assignee ? (
            <span className="ml-auto" title={task.assignee.name}>
              <PersonAvatar person={task.assignee} />
            </span>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
