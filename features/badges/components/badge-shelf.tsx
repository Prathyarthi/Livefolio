"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useBadges } from "@/features/badges/api/use-badges";
import { BadgeMedallion } from "@/features/badges/components/badge-medallion";
import { BADGES } from "@/lib/badges-catalog";
import { cn } from "@/lib/utils";

function formatEarned(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Overview "Badges" collection tile: earned badges only; renders nothing if none exist after load. */
export function BadgeShelf({
  className,
  showSkeleton = false,
}: {
  className?: string;
  showSkeleton?: boolean;
} = {}) {
  const { data, isLoading } = useBadges();

  if (isLoading) {
    return showSkeleton ? (
      <Skeleton className={cn("min-h-44 w-full rounded-[var(--radius-xl)]", className)} />
    ) : null;
  }

  const badges = data?.badges ?? [];
  if (!badges.length) return null;

  return (
    <section
      aria-labelledby="overview-badges-title"
      className={cn(
        "flex flex-col justify-between gap-4 rounded-[var(--radius-xl)] border border-border-default bg-surface-raised p-6 shadow-[var(--shadow-card)]",
        className,
      )}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="overview-badges-title" className="text-h3 text-text-primary">
          Badges
        </h2>
        <span className="text-xs tabular-nums text-text-muted">
          {badges.length} of {BADGES.length} earned
        </span>
      </div>
      <ul className="flex flex-wrap items-start gap-x-3 gap-y-3">
        {badges.map((badge) => (
          <li key={badge.key} className="flex w-[4.75rem] flex-col items-center gap-1.5 text-center">
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label={badge.name}
                  className="rounded-full outline-none transition-transform duration-200 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-brand-primary"
                >
                  <BadgeMedallion badgeKey={badge.key} className="size-16" />
                </button>
              </TooltipTrigger>
              <TooltipContent className="max-w-56 text-center">
                <p className="font-semibold">{badge.name}</p>
                <p className="text-xs opacity-85">{badge.description}</p>
                <p className="mt-0.5 text-[11px] opacity-70">
                  Earned {formatEarned(badge.awardedAt)}
                </p>
              </TooltipContent>
            </Tooltip>
            <p className="line-clamp-2 text-xs font-medium leading-tight text-text-primary">
              {badge.name}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}