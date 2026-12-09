import Link from "next/link";
import {
  ArrowUpRight,
  BadgeCheck,
  MapPin,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { LogoMark } from "@/components/logo";
import { RichText } from "@/components/rich-text";
import { OrgBanner, OrgLogo } from "@/features/organization/components/org-logo";
import {
  companyWebsiteHref,
  companyWebsiteLabel,
  publicCompanyPlainDescription,
  publicCompanyPlainName,
  type PublicCompany,
} from "@/features/organization/lib/public-company";
import { orgDashboardPath } from "@/features/organization/lib/paths";
import {
  EMPLOYMENT_TYPE_LABELS,
  WORKPLACE_TYPE_LABELS,
  formatJobMeta,
} from "@/features/jobs/constants/labels";
import { siteConfig } from "@/lib/site";
import { cn } from "@/lib/utils";

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="font-display text-2xl font-semibold tracking-tight text-text-primary md:text-3xl">
      {children}
    </h2>
  );
}

export function PublicCompanyPage({
  company,
  canManage = false,
}: {
  company: PublicCompany;
  canManage?: boolean;
}) {
  const name = publicCompanyPlainName(company);
  const description = publicCompanyPlainDescription(company);
  const accent = company.brandColor?.trim() || "var(--brand-primary)";
  const websiteHref = company.websiteUrl
    ? companyWebsiteHref(company.websiteUrl)
    : null;
  const locationLabel = company.location?.trim() || null;

  const metaBits = [company.industry?.trim(), locationLabel].filter(Boolean);

  return (
    <div className="min-h-screen bg-surface-base text-text-primary">
      <header className="sticky top-0 z-20 border-b border-border-default bg-surface-raised/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-3.5 md:px-6">
          <Link href="/" className="flex items-center gap-2">
            <LogoMark className="h-7 w-7" />
            <span className="font-display text-sm font-bold text-brand-primary">
              {siteConfig.name}
            </span>
          </Link>
          {canManage ? (
            <Button asChild variant="ghost" size="sm">
              <Link href={orgDashboardPath(company.slug)}>Dashboard</Link>
            </Button>
          ) : null}
        </div>
      </header>

      <div className="mx-auto w-full max-w-5xl px-4 pt-6 md:px-6 md:pt-8">
        <section className="relative isolate overflow-hidden rounded-[var(--radius-xl)] border border-border-default shadow-[var(--shadow-card)]">
          <div className="relative h-40 overflow-hidden md:h-52">
            {company.bannerUrl ? (
              <OrgBanner
                bannerUrl={company.bannerUrl}
                brandColor={company.brandColor}
                className="h-full w-full object-cover"
              />
            ) : (
              <div
                className="h-full w-full"
                style={{
                  background: `linear-gradient(145deg, ${accent} 0%, color-mix(in srgb, ${accent} 35%, #0f172a) 55%, #0b1220 100%)`,
                }}
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-black/10" />
          </div>

          <div className="relative bg-surface-raised px-5 pb-6 pt-0 md:px-7 md:pb-7">
            <div className="flex flex-wrap items-end gap-4">
              {company.logoUrl ? (
                <div className="-mt-10 inline-flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-lg)] border border-border-default bg-white shadow-[var(--shadow-card)] md:-mt-12 md:size-20">
                  <OrgLogo
                    name={name}
                    logoUrl={company.logoUrl}
                    brandColor={company.brandColor}
                    size="lg"
                    className="size-full object-contain p-1.5"
                  />
                </div>
              ) : null}

              <div className="min-w-0 flex-1 space-y-3 pb-1 pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-3xl font-semibold tracking-tight text-text-primary md:text-4xl">
                    {name}
                  </h1>
                  {company.verified ? (
                    <BadgeCheck
                      className="h-6 w-6 shrink-0 text-brand-secondary md:h-7 md:w-7"
                      aria-label="Verified company"
                    />
                  ) : null}
                </div>

                {description ? (
                  <p className="max-w-2xl text-sm leading-relaxed text-text-secondary md:text-base">
                    {description.length > 160
                      ? `${description.slice(0, 157).trimEnd()}…`
                      : description}
                  </p>
                ) : (
                  <p className="max-w-2xl text-sm leading-relaxed text-text-secondary md:text-base">
                    {metaBits.length > 0
                      ? metaBits.join(" · ")
                      : "Hiring on Livefolio."}
                  </p>
                )}

                {websiteHref ? (
                  <div className="pt-1">
                    <Button asChild variant="outline">
                      <a href={websiteHref} target="_blank" rel="noreferrer">
                        {companyWebsiteLabel(company.websiteUrl!)}
                        <ArrowUpRight className="h-4 w-4" />
                      </a>
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </section>
      </div>

      <main className="mx-auto w-full max-w-5xl space-y-16 px-4 py-10 md:px-6 md:py-14">
        {(description ||
          company.productsServices ||
          company.additionalInfo ||
          metaBits.length > 0) && (
          <section className="grid gap-10 lg:grid-cols-[minmax(0,1.4fr)_minmax(240px,0.8fr)]">
            <div className="space-y-8">
              {description ? (
                <div className="space-y-4">
                  <SectionHeading>About</SectionHeading>
                  <div className="max-w-prose text-[15px] leading-relaxed text-text-secondary md:text-base">
                    <RichText text={company.description ?? ""} />
                  </div>
                </div>
              ) : null}

              {company.productsServices?.trim() ? (
                <div className="space-y-4">
                  <SectionHeading>Products & services</SectionHeading>
                  <p className="max-w-prose whitespace-pre-wrap text-[15px] leading-relaxed text-text-secondary md:text-base">
                    {company.productsServices}
                  </p>
                </div>
              ) : null}

              {company.additionalInfo?.trim() ? (
                <div className="space-y-4">
                  <SectionHeading>More</SectionHeading>
                  <p className="max-w-prose whitespace-pre-wrap text-[15px] leading-relaxed text-text-secondary md:text-base">
                    {company.additionalInfo}
                  </p>
                </div>
              ) : null}
            </div>

            <aside className="space-y-6 lg:pt-2">
              {company.industry?.trim() ? (
                <div>
                  <p className="text-sm text-text-muted">Industry</p>
                  <p className="mt-1 text-base font-medium text-text-primary">
                    {company.industry}
                  </p>
                </div>
              ) : null}
              {locationLabel ? (
                <div>
                  <p className="text-sm text-text-muted">Location</p>
                  <p className="mt-1 flex items-start gap-2 text-base font-medium text-text-primary">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" />
                    <RichText as="span" text={locationLabel} />
                  </p>
                </div>
              ) : null}
              {company.address?.trim() ? (
                <div>
                  <p className="text-sm text-text-muted">Address</p>
                  <p className="mt-1 whitespace-pre-wrap text-base text-text-primary">
                    {company.address}
                  </p>
                </div>
              ) : null}
              {company.email?.trim() ? (
                <div>
                  <p className="text-sm text-text-muted">Email</p>
                  <a
                    href={`mailto:${company.email}`}
                    className="mt-1 inline-block text-base font-medium text-brand-primary underline-offset-4 hover:underline"
                  >
                    {company.email}
                  </a>
                </div>
              ) : null}
              {company.phone?.trim() ? (
                <div>
                  <p className="text-sm text-text-muted">Phone</p>
                  <a
                    href={`tel:${company.phone}`}
                    className="mt-1 inline-block text-base font-medium text-text-primary"
                  >
                    {company.phone}
                  </a>
                </div>
              ) : null}
              {company.socialLinks.length > 0 ? (
                <div>
                  <p className="text-sm text-text-muted">Social</p>
                  <ul className="mt-2 space-y-2">
                    {company.socialLinks.map((link) => (
                      <li key={`${link.platform}-${link.url}`}>
                        <a
                          href={
                            /^https?:\/\//i.test(link.url)
                              ? link.url
                              : `https://${link.url}`
                          }
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-base font-medium text-brand-primary underline-offset-4 hover:underline"
                        >
                          {link.platform}
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </aside>
          </section>
        )}

        <section id="open-roles" className="scroll-mt-24 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <SectionHeading>Open roles</SectionHeading>
            <p className="text-sm text-text-muted">
              {company.jobs.length === 0
                ? "None right now"
                : `${company.jobs.length} open`}
            </p>
          </div>

          {company.jobs.length === 0 ? (
            <p className="max-w-xl text-[15px] leading-relaxed text-text-secondary">
              No published roles at the moment. Check back soon
              {websiteHref ? ", or visit the company website." : "."}
            </p>
          ) : (
            <ul className="divide-y divide-border-default border-y border-border-default">
              {company.jobs.map((job) => {
                const meta = formatJobMeta([
                  job.department,
                  job.location,
                  job.employmentType
                    ? EMPLOYMENT_TYPE_LABELS[job.employmentType]
                    : null,
                  job.workplaceType
                    ? WORKPLACE_TYPE_LABELS[job.workplaceType]
                    : null,
                ]);
                return (
                  <li key={job.id}>
                    <Link
                      href={`/jobs/${job.slug}`}
                      className={cn(
                        "group flex flex-wrap items-center justify-between gap-3 py-5 transition-colors",
                        "hover:bg-surface-raised/60",
                      )}
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="truncate text-lg font-semibold tracking-tight text-text-primary group-hover:text-brand-primary">
                          <RichText as="span" text={job.title} />
                        </p>
                        {meta ? (
                          <p className="text-sm text-text-secondary">{meta}</p>
                        ) : null}
                      </div>
                      <span className="inline-flex items-center gap-1 font-mono text-sm font-medium text-brand-secondary">
                        View role
                        <ArrowUpRight className="h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}