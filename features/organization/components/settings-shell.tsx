"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useOrganization } from "@/features/organization/api/use-organization";
import { PageSkeleton, QueryError } from "@/features/organization/components/workspace-ui";
import { settingsPath } from "@/features/organization/lib/paths";
import { cn } from "@/lib/utils";

export function SettingsShell({ orgSlug, children }: { orgSlug: string; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: org, isLoading, error, refetch } = useOrganization(orgSlug);
  const canManage = org?.permissions.manageOrganization ?? false;
  const sections = [
    ...(canManage
      ? [
          { label: "Company details", href: settingsPath(orgSlug) },
          { label: "Branding", href: settingsPath(orgSlug, "branding") },
          { label: "Job stages", href: settingsPath(orgSlug, "stages") },
          { label: "Integrations", href: settingsPath(orgSlug, "integrations") },
        ]
      : []),
    { label: "Workspaces", href: settingsPath(orgSlug, "workspaces") },
    { label: "Team", href: settingsPath(orgSlug, "team") },
  ];
  const isActive = (href: string) =>
    pathname === href || (href !== settingsPath(orgSlug) && pathname.startsWith(`${href}/`));
  // Company details, branding, stages and integrations are for owners and admins.
  const hidden = Boolean(org) && !sections.some((section) => isActive(section.href));
  const fallback = settingsPath(orgSlug, "workspaces");

  useEffect(() => {
    if (hidden) router.replace(fallback);
  }, [hidden, router, fallback]);

  if (isLoading || hidden) return <PageSkeleton />;
  if (!org) {
    return (
      <div className="p-4 md:p-8">
        <QueryError error={error} onRetry={() => void refetch()} />
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 p-4 pb-12 md:p-8">
      <h1 className="text-xl font-semibold tracking-tight text-text-primary">Settings</h1>
      <div className="grid items-start gap-6 lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-12">
        <nav
          aria-label="Settings"
          className="-mx-4 overflow-x-auto px-4 lg:sticky lg:top-8 lg:mx-0 lg:-ml-3 lg:px-0"
        >
          <ul className="flex w-max gap-1 lg:w-auto lg:flex-col">
            {sections.map((section) => {
              const active = isActive(section.href);
              return (
                <li key={section.href}>
                  <Button
                    asChild
                    variant="ghost"
                    size="sm"
                    className={cn(
                      "w-full justify-start",
                      active ? "bg-surface-sunken text-text-primary" : "text-text-secondary",
                    )}
                  >
                    <Link href={section.href} aria-current={active ? "page" : undefined}>
                      {section.label}
                    </Link>
                  </Button>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="min-w-0 max-w-[46rem]">{children}</div>
      </div>
    </div>
  );
}

/** Heading of one settings section, with its main action on the right. */
export function SettingsHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 className="text-base font-semibold text-text-primary">{title}</h2>
        {description ? <p className="text-sm text-text-secondary">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}
