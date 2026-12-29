import { ArrowUpRight, BadgeCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { PlatformIcon } from "@/components/icons";
import { getPlatformIcon } from "@/features/templates/utils";
import type { PublicConnectedPortfolio } from "@/features/connected-portfolio/lib/types";
import { RemoteImage } from "./remote-image";
import { SitePreviewFrame } from "./site-preview-frame";

const ink = "text-[#25231f]";
const mute = "text-[#6d685f]";
const hairline = "border-[#25231f]/14";

function formatList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/**
 * Where the owner's portfolio lives, for the Livefolio page whose primary portfolio is a
 * connected site. Sits inside the Paper template and shares its look. Server-safe.
 */
export type ConnectedPlatform = {
  platform: string;
  url: string;
  username: string | null;
};

export function PortfolioSiteSection({
  site,
  siteHref,
  name,
  hasDetails,
  platforms,
}: {
  site: PublicConnectedPortfolio;
  /** Tracked link to the site. */
  siteHref: string;
  name: string;
  /** More about the owner follows this section. */
  hasDetails: boolean;
  /** Platforms the owner connected on Livefolio (GitHub, LinkedIn…). */
  platforms: ConnectedPlatform[];
}) {
  const platformNames = platforms.map((p) => getPlatformIcon(p.platform));
  const siteTitle = site.title?.trim() || site.hostname;
  const first = name.trim().split(/\s+/)[0] ?? "";
  const firstName =
    first && first === first.toUpperCase()
      ? first.charAt(0) + first.slice(1).toLowerCase()
      : first;

  return (
    <>
      <section
        aria-labelledby="portfolio-heading"
        className={cn("mt-10 border-t pt-10", hairline)}
      >
        <p className={cn("mb-8 max-w-[40rem] text-base leading-7", mute)}>
          {firstName ? `${firstName}'s` : "Their"} portfolio lives on{" "}
          <span className={cn("font-medium", ink)}>{site.hostname}</span>. Open
          it to see their work.
          {platforms.length > 0 ? (
            <>
              {" "}
              Connected platforms:{" "}
              <span className={cn("font-medium", ink)}>
                {formatList(platformNames)}
              </span>
              .
            </>
          ) : null}
          {hasDetails ? " A summary of their profile follows below." : ""}
        </p>
        <div className="mb-6 flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 flex-col gap-2">
            <p
              className={cn(
                "flex flex-wrap items-center gap-x-3 gap-y-1 text-xs uppercase tracking-[0.14em]",
                mute,
              )}
            >
              <span>Portfolio · {site.platformLabel}</span>
              {site.verified ? (
                <span className="inline-flex items-center gap-1 normal-case tracking-normal">
                  <BadgeCheck
                    className="size-3.5 text-[var(--lf-accent)]"
                    aria-hidden
                  />
                  Verified owner
                </span>
              ) : null}
            </p>
            <h2
              id="portfolio-heading"
              className={cn(
                "flex min-w-0 items-center gap-2 font-[family-name:var(--font-paper-display)] text-2xl font-semibold tracking-[-0.015em]",
                ink,
              )}
            >
              <RemoteImage
                src={site.faviconUrl}
                width={24}
                height={24}
                className="size-6 shrink-0 rounded-sm"
                fallback={null}
              />
              <span className="min-w-0 break-words">{siteTitle}</span>
            </h2>
            {site.description ? (
              <p className={cn("max-w-[40rem] text-sm leading-7", mute)}>
                {site.description}
              </p>
            ) : null}
          </div>
          <a
            href={siteHref}
            target="_blank"
            rel="noopener noreferrer"
            data-lf-label={`Portfolio: ${site.hostname}`}
            className="inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-none border border-[#25231f] bg-[#25231f] px-4 py-2 text-sm font-medium text-[#fbfaf4] transition-colors hover:bg-[#25231f]/88 sm:w-auto"
          >
            View portfolio
            <ArrowUpRight className="size-4" aria-hidden />
          </a>
        </div>
        <a
          href={siteHref}
          target="_blank"
          rel="noopener noreferrer"
          data-lf-label={`Portfolio preview: ${site.hostname}`}
          aria-label={`Open ${siteTitle}`}
          className="group block outline-none focus-visible:ring-2 focus-visible:ring-[var(--lf-accent)]"
        >
          <SitePreviewFrame
            hostname={site.hostname}
            imageUrl={site.previewImageUrl}
            className="rounded-none border-[#25231f]/14 shadow-[0_1px_0_rgba(37,35,31,0.05)] transition-transform duration-300 group-hover:-translate-y-0.5"
            imageClassName={
              site.previewImageUrl ? undefined : "aspect-[5/2] sm:aspect-[4/1]"
            }
          />
        </a>
      </section>
      {platforms.length > 0 ? (
        <section
          aria-labelledby="platforms-heading"
          className={cn("mt-10 border-t pt-10", hairline)}
        >
          <div className="mb-6">
            <h2
              id="platforms-heading"
              className={cn(
                "font-[family-name:var(--font-paper-display)] text-2xl font-semibold leading-tight tracking-[-0.015em] @md:text-[1.7rem]",
                ink,
              )}
            >
              Connected platforms
            </h2>
            <p className={cn("mt-2 text-sm leading-6", mute)}>
              Profiles {firstName || "the owner"} connected on Livefolio.
            </p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {platforms.map((p) => {
              const username = p.username?.replace(/^@+/, "").trim();
              return (
                <li key={`${p.platform}-${p.url}`} className="min-w-0">
                  <a
                    href={p.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-lf-track="social"
                    data-lf-label={p.platform}
                    className={cn(
                      "group flex h-full items-center gap-3 border bg-[#fffef9] px-4 py-3 transition-colors hover:border-[#25231f]/40",
                      hairline,
                    )}
                  >
                    <PlatformIcon
                      platform={p.platform}
                      className={cn("size-5 shrink-0", ink)}
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className={cn("text-sm font-medium", ink)}>
                        {getPlatformIcon(p.platform)}
                      </span>
                      {username ? (
                        <span className={cn("truncate text-xs", mute)}>
                          @{username}
                        </span>
                      ) : null}
                    </span>
                    <ArrowUpRight
                      className={cn("size-4 shrink-0", mute)}
                      aria-hidden
                    />
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </>
  );
}
