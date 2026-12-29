"use client";

import { AlertCircle, FileText, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useReadSiteDetails,
  useSiteDetails,
} from "@/features/connected-portfolio/api/use-connected-portfolio";
import { formatCheckedAt } from "@/features/connected-portfolio/lib/format";
import type { SiteProfile } from "@/features/connected-portfolio/lib/site-profile";
import { isOngoing } from "@/lib/portfolio-date";

function yearRange({
  startDate: start,
  endDate: end,
  startDatePrecision,
  endDatePrecision,
}: {
  startDate: string | null;
  endDate: string | null;
  startDatePrecision?: string | null;
  endDatePrecision?: string | null;
}): string | null {
  const year = (iso: string | null) => (iso ? new Date(iso).getUTCFullYear().toString() : null);
  const from = year(start);
  const to = end
    ? year(end)
    : isOngoing(start, end, startDatePrecision, endDatePrecision)
      ? "Present"
      : null;
  if (!from && !to) return null;
  return from === to ? from : [from, to].filter(Boolean).join(" – ");
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-border-default pt-5 first:border-t-0 first:pt-0">
      <h3 className="text-label uppercase text-text-secondary">{title}</h3>
      {children}
    </section>
  );
}

function Entry({ title, meta, body }: { title: string; meta?: string | null; body?: string | null }) {
  return (
    <li className="flex flex-col gap-0.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="text-body-sm font-medium text-text-primary">{title}</p>
        {meta ? <p className="text-xs text-text-muted">{meta}</p> : null}
      </div>
      {body ? <p className="line-clamp-3 whitespace-pre-line text-xs text-text-secondary">{body}</p> : null}
    </li>
  );
}

function DetailsBody({ details }: { details: SiteProfile }) {
  return (
    <div className="flex flex-col gap-5">
      {details.name || details.headline || details.summary ? (
        <Section title="Profile">
          <div className="flex flex-col gap-1">
            {details.name ? <p className="text-body font-medium text-text-primary">{details.name}</p> : null}
            {details.headline || details.location ? (
              <p className="text-body-sm text-text-secondary">
                {[details.headline, details.location].filter(Boolean).join(" · ")}
              </p>
            ) : null}
            {details.summary ? (
              <p className="mt-1 whitespace-pre-line text-body-sm text-text-secondary">{details.summary}</p>
            ) : null}
          </div>
        </Section>
      ) : null}

      {details.experiences.length > 0 ? (
        <Section title="Experience">
          <ul className="flex flex-col gap-4">
            {details.experiences.map((e, i) => (
              <Entry
                key={`${e.company}-${e.role}-${i}`}
                title={[e.role, e.company].filter(Boolean).join(" · ")}
                meta={yearRange(e)}
                body={e.description}
              />
            ))}
          </ul>
        </Section>
      ) : null}

      {details.projects.length > 0 ? (
        <Section title="Projects">
          <ul className="flex flex-col gap-4">
            {details.projects.map((p, i) => (
              <Entry
                key={`${p.title}-${i}`}
                title={p.title}
                meta={p.techStack.slice(0, 4).join(", ") || null}
                body={p.description}
              />
            ))}
          </ul>
        </Section>
      ) : null}

      {details.skills.length > 0 ? (
        <Section title="Skills">
          <div className="flex flex-wrap gap-1.5">
            {details.skills.map((s) => (
              <Badge key={s.name} variant="neutral">
                {s.name}
              </Badge>
            ))}
          </div>
        </Section>
      ) : null}

      {details.educations.length > 0 ? (
        <Section title="Education">
          <ul className="flex flex-col gap-4">
            {details.educations.map((e, i) => (
              <Entry
                key={`${e.institution}-${i}`}
                title={e.institution}
                meta={yearRange(e)}
                body={[e.degree, e.field].filter(Boolean).join(", ") || null}
              />
            ))}
          </ul>
        </Section>
      ) : null}

      {details.certifications.length > 0 ? (
        <Section title="Certifications">
          <ul className="flex flex-col gap-3">
            {details.certifications.map((c, i) => (
              <Entry key={`${c.name}-${i}`} title={c.name} meta={c.issuer || null} />
            ))}
          </ul>
        </Section>
      ) : null}

      {details.achievements.length > 0 ? (
        <Section title="Achievements">
          <ul className="flex flex-col gap-3">
            {details.achievements.map((a, i) => (
              <Entry key={`${a.title}-${i}`} title={a.title} />
            ))}
          </ul>
        </Section>
      ) : null}

      {details.customSections.map((section, i) => (
        <Section key={`${section.label}-${i}`} title={section.label}>
          <ul className="flex flex-col gap-3">
            {section.items.map((item, j) => {
              const title = typeof item.title === "string" ? item.title : "";
              const body = typeof item.description === "string" ? item.description : null;
              return title ? <Entry key={`${title}-${j}`} title={title} body={body} /> : null;
            })}
          </ul>
        </Section>
      ))}
    </div>
  );
}

export function SiteDetailsPanel() {
  const { data: state, isLoading } = useSiteDetails();
  const read = useReadSiteDetails();
  const reading = state?.status === "reading" || read.isPending;

  function handleRead() {
    read.mutate(undefined, {
      onSuccess: () =>
        toast.success("Reading your site", {
          description: "Keep using Livefolio. We'll notify you when it's done.",
        }),
      onError: (e) => toast.error(e.message),
    });
  }

  if (isLoading) {
    return <Skeleton className="h-64 w-full rounded-[var(--radius-lg)]" />;
  }

  const readButton = (
    <Button variant="outline" size="sm" onClick={handleRead} disabled={reading}>
      {reading ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
      {reading ? "Reading…" : state ? "Read again" : "Read my site"}
    </Button>
  );

  if (!state || (!state.details && state.status !== "reading")) {
    return (
      <Card>
        <CardContent>
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FileText aria-hidden />
              </EmptyMedia>
              <EmptyTitle>{state ? "No details found yet" : "Your site has not been read yet"}</EmptyTitle>
              <EmptyDescription>
                {state?.error
                  ?? "We read your experience, skills and projects from your site so you can apply to jobs without filling them in again."}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>{readButton}</EmptyContent>
          </Empty>
        </CardContent>
      </Card>
    );
  }

  const readAt = formatCheckedAt(state.readAt);

  return (
    <div className="flex flex-col gap-4">
      {state.status === "reading" ? (
        <Alert role="status">
          <Loader2 className="animate-spin" aria-hidden />
          <AlertTitle>Reading your site</AlertTitle>
          <AlertDescription>
            This usually takes a minute or two. Keep using Livefolio, and we&apos;ll notify you when
            it&apos;s done.
            {state.details ? " Until then, applications use the details below." : null}
          </AlertDescription>
        </Alert>
      ) : state.status !== "ready" && state.error ? (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertTitle>The last read did not finish</AlertTitle>
          <AlertDescription>
            <p>{state.error}</p>
            <p>Applications keep using the details below.</p>
          </AlertDescription>
        </Alert>
      ) : null}

      {state.details ? (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex flex-col gap-1.5">
              <CardTitle>Details from your site</CardTitle>
              <CardDescription>
                Applications use these when your site is your primary portfolio, or when your
                Livefolio has no details.{readAt ? ` Read ${readAt}.` : ""}
              </CardDescription>
            </div>
            {readButton}
          </CardHeader>
          <CardContent>
            <DetailsBody details={state.details} />
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="flex flex-col gap-3">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
