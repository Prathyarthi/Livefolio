import { ArrowUpRight, BadgeCheck, FileSearch } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import type { PublicConnectedPortfolio } from "@/features/connected-portfolio/lib/types";
import { RemoteImage } from "./remote-image";
import { SitePreviewFrame } from "./site-preview-frame";

export type ConnectedPortfolioCardData = Omit<PublicConnectedPortfolio, "isPrimary"> & {
  isPrimary?: boolean;
  detailsFromSite?: boolean;
  detailsReadAt?: string | null;
};

function detailsNote(portfolio: ConnectedPortfolioCardData): string {
  const readOn = portfolio.detailsReadAt
    ? ` on ${new Date(portfolio.detailsReadAt).toLocaleDateString(undefined, { dateStyle: "medium" })}`
    : "";
  return `The experience, skills and projects in this profile were read from this site${readOn}.${
    portfolio.verified ? "" : " Ownership of the site is not verified."
  }`;
}

/**
 * Display card for a connected portfolio on the apply page and recruiter views.
 * Server-safe (no hooks).
 */
export function ConnectedPortfolioCard({
  portfolio,
  href,
  eyebrow = "Portfolio",
  className,
  compact = false,
}: {
  portfolio: ConnectedPortfolioCardData;
  /** Where "View portfolio" goes: a tracking link where one exists, the site itself otherwise. */
  href: string;
  eyebrow?: string;
  className?: string;
  compact?: boolean;
}) {
  const title = portfolio.title?.trim() || portfolio.hostname;

  return (
    <article
      className={cn(
        "overflow-hidden rounded-[var(--radius-lg)] border border-border-default bg-surface-raised text-text-primary shadow-[var(--shadow-card)]",
        compact ? "" : "sm:grid sm:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]",
        className,
      )}
    >
      {!compact ? (
        <div className="p-3 sm:p-4 sm:pr-0">
          <SitePreviewFrame hostname={portfolio.hostname} imageUrl={portfolio.previewImageUrl} />
        </div>
      ) : null}

      <div className={cn("flex min-w-0 flex-col gap-3", compact ? "p-4" : "p-5 pt-2 sm:p-6")}>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="eyebrow mr-1 uppercase">{eyebrow}</span>
          <Badge variant="neutral">{portfolio.platformLabel}</Badge>
          {portfolio.isPrimary ? <Badge variant="brand">Primary portfolio</Badge> : null}
          {portfolio.verified ? (
            <Badge variant="success">
              <BadgeCheck aria-hidden />
              Verified owner
            </Badge>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="flex min-w-0 items-center gap-2 text-h3 text-text-primary">
            <RemoteImage
              src={portfolio.faviconUrl}
              width={20}
              height={20}
              loading="lazy"
              className="size-5 shrink-0 rounded-sm"
              fallback={null}
            />
            <span className="truncate">{title}</span>
          </h2>
          <p className="truncate text-body-sm text-text-muted">{portfolio.hostname}</p>
          {portfolio.description && !compact ? (
            <p className="line-clamp-2 text-body-sm text-text-secondary">{portfolio.description}</p>
          ) : null}
        </div>

        {portfolio.detailsFromSite && !compact ? (
          <p className="flex items-start gap-2 rounded-[var(--radius-md)] bg-surface-sunken px-3 py-2 text-xs text-text-secondary">
            <FileSearch className="mt-px size-3.5 shrink-0" aria-hidden />
            {detailsNote(portfolio)}
          </p>
        ) : null}

        <div>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            data-lf-label={`Portfolio: ${portfolio.hostname}`}
            className={cn(buttonVariants({ size: compact ? "sm" : "default" }), "w-full sm:w-auto")}
          >
            View portfolio
            <ArrowUpRight aria-hidden />
          </a>
        </div>
      </div>
    </article>
  );
}
