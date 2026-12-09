"use client";

import { Fragment, useMemo, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { useOrganization } from "@/features/organization/api/use-organization";
import {
  ORG_ROUTE_SEGMENTS,
  orgDashboardPath,
  orgPath,
} from "@/features/organization/lib/paths";
import { stripRichTextToPlain } from "@/lib/rich-text";
import { cn } from "@/lib/utils";

export type HiringCrumb = {
  label: ReactNode;
  href?: string;
};

export function HiringBreadcrumb({
  items,
  className,
}: {
  items: HiringCrumb[];
  className?: string;
}) {
  if (items.length === 0) return null;

  return (
    <Breadcrumb className={className}>
      <BreadcrumbList>
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <Fragment key={`${index}-${typeof item.label === "string" ? item.label : "crumb"}`}>
              {index > 0 ? <BreadcrumbSeparator /> : null}
              <BreadcrumbItem>
                {isLast || !item.href ? (
                  <BreadcrumbPage className="max-w-[12rem] truncate sm:max-w-[16rem]">
                    {item.label}
                  </BreadcrumbPage>
                ) : (
                  <BreadcrumbLink asChild>
                    <Link
                      href={item.href}
                      className="max-w-[10rem] truncate sm:max-w-[14rem]"
                    >
                      {item.label}
                    </Link>
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

export function buildHiringCrumbs({
  pathname,
  orgSlug,
  orgName,
  workspaceName,
}: {
  pathname: string;
  orgSlug: string;
  orgName: string;
  workspaceName?: string | null;
}): HiringCrumb[] {
  const base = orgPath(orgSlug);
  const dashboardHref = orgDashboardPath(orgSlug);
  const items: HiringCrumb[] = [
    { label: "Organizations", href: "/company" },
  ];

  if (!pathname.startsWith(base)) {
    items.push({ label: orgName });
    return items;
  }

  const rest = pathname.slice(base.length).replace(/^\//, "");
  const parts = rest ? rest.split("/").filter(Boolean) : [];

  if (
    parts.length === 0 ||
    (parts.length === 1 && parts[0] === "dashboard")
  ) {
    items.push({ label: orgName, href: dashboardHref });
    items.push({ label: "Dashboard" });
    return items;
  }

  const first = parts[0]!;

  if (first === "settings" || first === "billing") {
    items.push({ label: orgName, href: dashboardHref });
    items.push({
      label: first === "settings" ? "Settings" : "Billing",
    });
    return items;
  }

  if (ORG_ROUTE_SEGMENTS.has(first)) {
    items.push({ label: orgName, href: dashboardHref });
    items.push({ label: first });
    return items;
  }

  const wsBase = `${base}/${first}`;
  const wsLabel = workspaceName?.trim() || first;
  items.push({ label: orgName, href: dashboardHref });

  if (parts.length === 1) {
    items.push({ label: wsLabel });
    return items;
  }

  items.push({ label: wsLabel, href: wsBase });
  const section = parts[1]!;

  if (section === "jobs") {
    const jobsHref = `${wsBase}/jobs`;
    if (parts.length === 2) {
      items.push({ label: "Jobs" });
      return items;
    }
    if (parts[2] === "new") {
      items.push({ label: "Jobs", href: jobsHref });
      items.push({ label: "New" });
      return items;
    }

    const jobId = parts[2]!;
    const jobHref = `${jobsHref}/${jobId}`;
    items.push({ label: "Jobs", href: jobsHref });

    if (parts.length === 3) {
      items.push({ label: "Job" });
      return items;
    }

    if (parts[3] === "applicants") {
      items.push({ label: "Job", href: jobHref });
      const applicantsHref = `${jobHref}/applicants`;
      if (parts.length === 4) {
        items.push({ label: "Applicants" });
        return items;
      }
      if (parts[4] === "compare") {
        items.push({ label: "Applicants", href: applicantsHref });
        items.push({ label: "Compare" });
        return items;
      }
      items.push({ label: "Applicants", href: applicantsHref });
      items.push({ label: "Applicant" });
      return items;
    }

    items.push({ label: "Job" });
    return items;
  }

  if (section === "talent") {
    items.push({ label: "Talent" });
    return items;
  }
  if (section === "settings") {
    items.push({ label: "Settings" });
    return items;
  }
  if (section === "agent") {
    items.push({ label: "Hiring agent" });
    return items;
  }

  return items;
}

export function CompanyBreadcrumbs({
  orgSlug,
  className,
}: {
  orgSlug: string;
  className?: string;
}) {
  const pathname = usePathname();
  const { data: org } = useOrganization(orgSlug);

  const orgName = stripRichTextToPlain(org?.name ?? "") || orgSlug;
  const pathAfterOrg = pathname.startsWith(`${orgPath(orgSlug)}/`)
    ? pathname.slice(`${orgPath(orgSlug)}/`.length)
    : "";
  const firstSegment = pathAfterOrg.split("/")[0] || "";
  const workspaceSlug =
    firstSegment && !ORG_ROUTE_SEGMENTS.has(firstSegment)
      ? firstSegment
      : undefined;
  const workspaceName =
    org?.workspaces?.find((workspace) => workspace.slug === workspaceSlug)
      ?.name ?? workspaceSlug;

  const items = useMemo(
    () =>
      buildHiringCrumbs({
        pathname,
        orgSlug,
        orgName,
        workspaceName,
      }),
    [pathname, orgSlug, orgName, workspaceName],
  );

  return (
    <div
      className={cn(
        "flex h-16 items-center border-b border-border-default px-4 md:px-8",
        className,
      )}
    >
      <HiringBreadcrumb items={items} />
    </div>
  );
}
