import Link from "next/link";
import { ExternalLink, Globe } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Shown on Preview while the connected site, not the template, is what the Livefolio link opens. */
export function PrimarySitePreviewNotice({
  hostname,
  publicUrl,
}: {
  hostname: string;
  publicUrl: string | null;
}) {
  return (
    <div
      role="status"
      className="flex flex-col gap-2 rounded-lg border border-brand-primary/30 bg-brand-light/40 px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <Globe className="mt-0.5 size-4 shrink-0 text-brand-primary" aria-hidden />
        <p className="min-w-0 text-sm leading-snug text-text-secondary">
          <span className="font-medium text-text-primary">Your portfolio site is primary.</span>{" "}
          Your Livefolio link opens a page built around{" "}
          <span className="font-semibold text-text-primary">{hostname}</span>. Template changes here only
          show if you switch back to your Livefolio profile.
        </p>
      </div>
      <div className="flex shrink-0 gap-2 pl-6 sm:pl-0">
        {publicUrl ? (
          <Button size="sm" className="gap-1.5" asChild>
            <a href={publicUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
              View public page
            </a>
          </Button>
        ) : null}
        <Button size="sm" variant={publicUrl ? "outline" : "default"} asChild>
          <Link href="/dashboard/portfolio-site">Change primary</Link>
        </Button>
      </div>
    </div>
  );
}
