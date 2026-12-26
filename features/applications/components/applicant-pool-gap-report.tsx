"use client";

import Link from "next/link";
import { RichText } from "@/components/rich-text";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { jobPath } from "@/features/organization/lib/paths";
import type { PoolGapReport } from "@/features/applications/lib/pool-gaps";
import { stripRichTextToPlain } from "@/lib/rich-text";

export function ApplicantPoolGapReport({
  report,
  orgSlug,
  jobId,
  canEditJob,
  caption,
}: {
  report: PoolGapReport;
  orgSlug: string;
  jobId: string;
  canEditJob: boolean;
  caption: string;
}) {
  if (report.rows.length === 0) {
    if (!canEditJob) return null;
    return (
      <p className="text-sm text-text-secondary">
        <Link
          href={jobPath(orgSlug, jobId, "settings")}
          className="text-text-primary underline underline-offset-4"
        >
          Add requirements
        </Link>{" "}
        to see which ones nobody here can show evidence for.
      </p>
    );
  }

  if (report.poolSize === 0) return null;

  const uncoveredRequired = report.rows.filter(
    (row) => row.type === "required" && row.matchedCount === 0,
  );
  const weakRequired = report.rows.filter(
    (row) =>
      row.type === "required" &&
      row.matchedCount > 0 &&
      row.coveragePercent < 25,
  );

  const sortedRows = [...report.rows].sort(
    (a, b) =>
      a.coveragePercent - b.coveragePercent ||
      (a.type === "required" ? 0 : 1) - (b.type === "required" ? 0 : 1),
  );
  const summary =
    uncoveredRequired.length > 0
      ? `No evidence for ${uncoveredRequired.map((row) => stripRichTextToPlain(row.label)).join(", ")}`
      : weakRequired.length > 0
        ? `Thin coverage on ${weakRequired.map((row) => stripRichTextToPlain(row.label)).join(", ")}`
        : "Every required item has evidence";

  return (
    <Accordion
      type="single"
      collapsible
      className="rounded-[var(--radius-lg)] border border-border-default bg-surface-raised"
    >
      <AccordionItem value="coverage" className="border-b-0">
        <AccordionTrigger className="px-4 py-3 hover:no-underline">
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1 text-left">
            <span className="text-sm font-medium text-text-primary">
              Pool coverage
            </span>
            <span
              className={cn(
                "truncate text-body-sm",
                uncoveredRequired.length > 0 ? "text-danger" : "text-text-secondary",
              )}
            >
              {summary}
            </span>
          </span>
        </AccordionTrigger>
        <AccordionContent className="space-y-4 px-4 pb-4">
          <p className="text-body-sm text-text-secondary">{caption}</p>
          <ul className="space-y-3">
            {sortedRows.map((row) => (
              <li key={`${row.type}::${row.label}`} className="space-y-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-body-sm text-text-primary">
                    <span className="font-medium">
                      <RichText as="span" text={row.label} />
                    </span>
                    <span className="ml-2 text-[13px] font-medium text-text-secondary">
                      {row.type === "required" ? "Required" : "Preferred"}
                    </span>
                  </p>
                  <p className="text-xs tabular-nums text-text-secondary">
                    {row.matchedCount}/{row.poolSize} · {row.coveragePercent}%
                  </p>
                </div>
                <Progress
                  value={row.coveragePercent}
                  aria-label={`${stripRichTextToPlain(row.label)} coverage`}
                  className={cn(
                    "h-1.5 bg-surface-sunken",
                    row.matchedCount === 0
                      ? "[&>[data-slot=progress-indicator]]:bg-danger"
                      : "[&>[data-slot=progress-indicator]]:bg-brand-primary",
                  )}
                />
              </li>
            ))}
          </ul>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
