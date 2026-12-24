"use client";

import Link from "next/link";
import { Copy, Eye, FileText, Globe, Pencil, SquareArrowOutUpRight } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RemoteImage } from "@/features/connected-portfolio/components/remote-image";
import type { OwnerConnectedPortfolio } from "@/features/connected-portfolio/lib/types";
import { getPortfolioPublicUrl } from "@/lib/domain";
import { cn } from "@/lib/utils";

export type OverviewPortfolio = {
  slug: string | null;
  isPublished: boolean;
  title: string;
  headline: string;
  avatarUrl: string | null;
  profileImageUrl: string | null;
  skills?: Array<{ name: string }>;
  experiences?: unknown[];
  projects?: Array<{ title: string; imageUrl: string | null }>;
};

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "LF"
  );
}

function hostOf(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

/**
 * Lead bento tile on Overview: what a visitor sees at the profile link right now,
 * framed as a cropped miniature of whichever portfolio is primary beside the link and actions.
 */
export function OverviewHero({
  portfolio,
  name,
  site,
  className,
}: {
  portfolio: OverviewPortfolio;
  name: string;
  site: OwnerConnectedPortfolio | null | undefined;
  className?: string;
}) {
  const publicUrl =
    portfolio.isPublished && portfolio.slug ? getPortfolioPublicUrl(portfolio.slug) : null;
  const sitePrimary = Boolean(site?.isPrimary);
  const isEmpty = !portfolio.skills?.length && !portfolio.experiences?.length;

  async function copyLink() {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy the link");
    }
  }

  const summary = !publicUrl
    ? "Publish it to get your link and appear in recruiter search."
    : sitePrimary && site
      ? `Your link opens a page built around ${site.hostname}, your primary portfolio.`
      : "Your link opens your Livefolio. Recruiters see it first.";

  return (
    <section
      aria-labelledby="overview-hero-title"
      className={cn(
        "overflow-hidden rounded-[var(--radius-xl)] border border-border-default bg-surface-raised shadow-[var(--shadow-card)] sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1.06fr)]",
        className,
      )}
    >
      <div className="flex flex-col justify-between gap-5 p-6">
        <div className="flex flex-col gap-2">
          <Badge variant={publicUrl ? "success" : "neutral"} className="w-fit">
            {publicUrl ? "Live" : "Draft"}
          </Badge>
          <h2 id="overview-hero-title" className="text-h3 text-text-primary">
            {publicUrl ? "Your portfolio is live" : "Your portfolio is a draft"}
          </h2>
          <p className="text-body-sm text-text-secondary">{summary}</p>
        </div>

        <div className="flex flex-col gap-3">
          {publicUrl ? (
            <div className="flex min-w-0 items-center gap-1 rounded-[var(--radius-md)] border border-border-default bg-surface-sunken py-1 pl-3 pr-1">
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-text-primary">
                {hostOf(publicUrl)}
              </span>
              <Button
                size="icon-sm"
                variant="ghost"
                onClick={copyLink}
                aria-label="Copy your link"
                className="shrink-0"
              >
                <Copy aria-hidden />
              </Button>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            {isEmpty ? (
              <Button asChild>
                <Link href="/dashboard/import">
                  <FileText aria-hidden />
                  Import resume
                </Link>
              </Button>
            ) : publicUrl ? (
              <Button asChild>
                <a href={publicUrl} target="_blank" rel="noreferrer">
                  <SquareArrowOutUpRight aria-hidden />
                  View live
                </a>
              </Button>
            ) : (
              <Button asChild>
                <Link href="/dashboard/preview">
                  <Eye aria-hidden />
                  Preview and publish
                </Link>
              </Button>
            )}
            <Button variant="outline" asChild>
              <Link href="/dashboard/edit">
                <Pencil aria-hidden />
                Edit
              </Link>
            </Button>
          </div>
        </div>
      </div>

      <ProfileStage
        portfolio={portfolio}
        name={name}
        host={publicUrl ? hostOf(publicUrl) : "Draft preview"}
        site={sitePrimary ? site ?? null : null}
      />
    </section>
  );
}

/**
 * Corner-bleed browser miniature: real words stay whole inside the visible left lane,
 * while placeholder bars and thumbnails bleed off the right and bottom edges.
 */
function ProfileStage({
  portfolio,
  name,
  host,
  site,
}: {
  portfolio: OverviewPortfolio;
  name: string;
  host: string;
  site: OwnerConnectedPortfolio | null;
}) {
  return (
    <div
      aria-hidden
      className="relative h-56 overflow-hidden border-t border-border-default bg-surface-sunken sm:h-auto sm:min-h-[18rem] sm:border-l sm:border-t-0"
    >
      <div className="absolute left-6 top-6 w-[28rem] overflow-hidden rounded-[var(--radius-lg)] border border-border-default bg-surface-raised shadow-[var(--shadow-modal)] sm:left-7 sm:top-7">
        <div className="flex h-8 items-center gap-1.5 border-b border-border-default px-3">
          <span className="size-2 rounded-full bg-border-default" />
          <span className="size-2 rounded-full bg-border-default" />
          <span className="size-2 rounded-full bg-border-default" />
          <span className="ml-2 max-w-44 truncate rounded-full bg-surface-sunken px-2.5 py-0.5 font-mono text-[10px] text-text-muted">
            {site ? site.hostname : host}
          </span>
        </div>
        <div className="h-[19rem]">
          {site ? (
            <SiteMiniature site={site} />
          ) : (
            <LivefolioMiniature portfolio={portfolio} name={name} />
          )}
        </div>
      </div>
    </div>
  );
}

function Line({ className }: { className?: string }) {
  return <span className={cn("block h-1.5 rounded-full bg-surface-sunken", className)} />;
}

function LivefolioMiniature({ portfolio, name }: { portfolio: OverviewPortfolio; name: string }) {
  const skills = (portfolio.skills ?? []).slice(0, 3);
  const projects = (portfolio.projects ?? []).slice(0, 2);
  const image = portfolio.profileImageUrl || portfolio.avatarUrl;

  return (
    <div className="flex flex-col gap-4 p-5">
      <div className="flex max-w-[14rem] items-center gap-3">
        <Avatar className="size-10 shrink-0">
          {image ? <AvatarImage src={image} alt="" /> : null}
          <AvatarFallback className="bg-brand-light text-xs font-semibold text-brand-primary">
            {initials(name)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="truncate font-display text-base font-semibold leading-tight text-text-primary">
            {name}
          </p>
          {portfolio.headline ? (
            <p className="truncate text-xs text-text-secondary">{portfolio.headline}</p>
          ) : (
            <Line className="mt-1.5 w-32" />
          )}
        </div>
      </div>

      {skills.length > 0 ? (
        <div className="flex max-h-6 max-w-[14.5rem] flex-wrap gap-1.5 overflow-hidden">
          {skills.map((skill) => (
            <span
              key={skill.name}
              className="rounded-full border border-border-default px-2 py-0.5 text-[10px] leading-tight text-text-secondary"
            >
              {skill.name}
            </span>
          ))}
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <Line className="w-[84%]" />
        <Line className="w-[68%]" />
        <Line className="w-[52%]" />
      </div>

      <div className="grid grid-cols-2 gap-3">
        {(projects.length > 0 ? projects : [null, null]).map((project, index) => (
          <div key={project?.title ?? index} className="flex flex-col gap-1.5">
            <div className="aspect-[4/3] overflow-hidden rounded-[var(--radius-md)] bg-surface-sunken">
              {project?.imageUrl ? (
                <RemoteImage
                  src={project.imageUrl}
                  className="size-full object-cover"
                  fallback={null}
                />
              ) : null}
            </div>
            {project && index === 0 ? (
              <p className="max-w-[11rem] truncate text-[10px] font-medium text-text-secondary">
                {project.title}
              </p>
            ) : (
              <Line className={index === 0 ? "w-3/5" : "w-2/5"} />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function SiteMiniature({ site }: { site: OwnerConnectedPortfolio }) {
  const fallback = (
    <div className="flex flex-col gap-4 p-5">
      <div className="flex max-w-[14rem] items-center gap-2">
        <RemoteImage
          src={site.faviconUrl}
          width={20}
          height={20}
          className="size-5 shrink-0 rounded-sm"
          fallback={<Globe className="size-4 shrink-0 text-text-muted" />}
        />
        <p className="truncate font-display text-base font-semibold text-text-primary">
          {site.title?.trim() || site.hostname}
        </p>
      </div>
      {site.description ? (
        <p className="line-clamp-2 max-w-[14rem] text-xs text-text-secondary">{site.description}</p>
      ) : null}
      <div className="flex flex-col gap-2">
        <Line className="w-[80%]" />
        <Line className="w-[64%]" />
      </div>
      <div className="aspect-[16/7] rounded-[var(--radius-md)] bg-surface-sunken" />
    </div>
  );

  return (
    <RemoteImage
      src={site.previewImageUrl}
      className="size-full object-cover object-top"
      fallback={fallback}
    />
  );
}