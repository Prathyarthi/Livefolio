import Link from "next/link";
import {
  PIPELINE_STAGE_LABELS,
  TRACK_STAGES,
  describeTrack,
  type StageCounts,
} from "@/features/applications/lib/pipeline";
import { cn } from "@/lib/utils";

/**
 * Where a job's candidates are, as one bar. Each stage takes the share of the
 * bar that its candidates are of the total, in the same colour everywhere.
 */
export function CandidateTrack({
  counts,
  className,
}: {
  counts: StageCounts;
  className?: string;
}) {
  const label = describeTrack(counts);
  const filled = TRACK_STAGES.filter((stage) => counts[stage]);
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        "flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full",
        filled.length === 0 && "bg-surface-sunken",
        className,
      )}
    >
      {filled.map((stage) => (
        <span
          key={stage}
          className="min-w-1.5"
          style={{ flex: `${counts[stage]} 1 0`, background: `var(--stage-${stage})` }}
        />
      ))}
    </span>
  );
}

/** The track at full size, with a key that also gives the exact counts. */
export function CandidateTrackSummary({
  counts,
  href,
  className,
}: {
  counts: StageCounts;
  href?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <CandidateTrack counts={counts} className="h-3" />
      <ul className="flex flex-wrap gap-x-6 gap-y-1.5 text-sm">
        {TRACK_STAGES.map((stage) => {
          const count = counts[stage] ?? 0;
          const content = (
            <>
              <span
                className={cn("size-2 rounded-full", count === 0 && "opacity-35")}
                style={{ background: `var(--stage-${stage})` }}
                aria-hidden
              />
              <span className={count ? "text-text-secondary" : "text-text-muted"}>
                {PIPELINE_STAGE_LABELS[stage]}
              </span>
              <span
                className={cn(
                  "tabular-nums",
                  count ? "font-semibold text-text-primary" : "text-text-muted",
                )}
              >
                {count.toLocaleString()}
              </span>
            </>
          );
          return (
            <li key={stage}>
              {href ? (
                <Link href={href} className="group flex items-center gap-1.5 hover:underline">
                  {content}
                </Link>
              ) : (
                <span className="flex items-center gap-1.5">{content}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
