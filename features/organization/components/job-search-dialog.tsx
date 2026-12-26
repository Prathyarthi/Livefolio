"use client";

import { useDeferredValue, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useJobSearch } from "@/features/jobs/api/use-job-board";
import { JOB_STATUS_LABELS } from "@/features/jobs/constants/labels";
import { jobPath } from "@/features/organization/lib/paths";
import { stripRichTextToPlain } from "@/lib/rich-text";

/** Finds a job by title, department or location across every workspace. */
export function JobSearchDialog({
  orgSlug,
  open,
  onOpenChange,
}: {
  orgSlug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const q = useDeferredValue(text.trim());
  const { data, isLoading, error } = useJobSearch(
    orgSlug,
    { filters: { q }, pageSize: 10 },
    { enabled: open },
  );
  const stageNames = new Map(data?.stages.map((stage) => [stage.id, stage.name]));

  function changeOpen(next: boolean) {
    if (!next) setText("");
    onOpenChange(next);
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent
        className="top-[12%] translate-y-0 gap-0 overflow-hidden p-0"
        showCloseButton={false}
      >
        <DialogTitle className="sr-only">Search jobs</DialogTitle>
        <DialogDescription className="sr-only">
          Type a job title, department or location.
        </DialogDescription>
        {/* The server does the matching, so the list is shown as returned. */}
        <Command shouldFilter={false}>
          <CommandInput
            value={text}
            onValueChange={setText}
            placeholder="Search jobs by title, department or location"
          />
          <CommandList className="max-h-[50vh]">
            <CommandEmpty>
              {error
                ? "Search isn't working right now. Try again in a moment."
                : isLoading
                  ? "Searching…"
                  : q
                    ? `No jobs match “${q}”.`
                    : "No jobs yet."}
            </CommandEmpty>
            {data?.jobs.length ? (
              <CommandGroup heading={q ? "Jobs" : "Recently active"}>
                {data.jobs.map((job) => (
                  <CommandItem
                    key={job.id}
                    value={job.id}
                    onSelect={() => {
                      changeOpen(false);
                      router.push(jobPath(orgSlug, job.id));
                    }}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {stripRichTextToPlain(job.title)}
                    </span>
                    <span className="shrink-0 text-xs text-text-muted">
                      {(job.stageId && stageNames.get(job.stageId)) ||
                        JOB_STATUS_LABELS[job.status]}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
