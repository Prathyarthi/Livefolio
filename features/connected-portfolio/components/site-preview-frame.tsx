import { Globe } from "lucide-react";
import { cn } from "@/lib/utils";
import { RemoteImage } from "./remote-image";

/**
 * The site's preview image in a minimal browser frame. Server-safe so the dashboard,
 * the public profile and recruiter views share one look.
 */
export function SitePreviewFrame({
  hostname,
  imageUrl,
  className,
  imageClassName,
}: {
  hostname: string;
  imageUrl: string | null;
  className?: string;
  imageClassName?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-[var(--radius-md)] border border-border-default bg-surface-sunken",
        className,
      )}
    >
      <div className="flex items-center gap-1.5 border-b border-border-default bg-surface-raised px-3 py-2">
        <span className="size-2 shrink-0 rounded-full bg-border-default" aria-hidden />
        <span className="size-2 shrink-0 rounded-full bg-border-default" aria-hidden />
        <span className="size-2 shrink-0 rounded-full bg-border-default" aria-hidden />
        <span className="ml-2 min-w-0 flex-1 truncate rounded-full bg-surface-sunken px-2.5 py-0.5 font-mono text-[11px] text-text-muted">
          {hostname}
        </span>
      </div>
      <div className={cn("relative aspect-[1200/630] w-full", imageClassName)}>
        <RemoteImage
          src={imageUrl}
          loading="lazy"
          className="absolute inset-0 size-full object-cover object-top"
          fallback={
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center">
              <Globe className="size-10 text-text-muted" aria-hidden />
              <span className="max-w-full truncate font-mono text-xs text-text-muted">{hostname}</span>
            </div>
          }
        />
      </div>
    </div>
  );
}
