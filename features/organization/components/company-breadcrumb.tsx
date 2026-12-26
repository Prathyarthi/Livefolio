"use client";

import { Fragment, useMemo, type ReactNode } from "react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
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
  orgDashboardPath,
  orgJobsPath,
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

const SECTION_LABELS: Record<string, string> = {
  settings: "Settings",
  billing: "Billing",
  talent: "Talent",
  agent: "Hiring agent",
};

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

  items.push({ label: orgName, href: dashboardHref });

  if (first === "jobs") {
    const jobsHref = orgJobsPath(orgSlug);
    const [, jobId, section, applicant] = parts;
    if (!jobId) return [...items, { label: "Jobs" }];
    items.push({ label: "Jobs", href: jobsHref });
    if (jobId === "new") return [...items, { label: "New" }];
    if (section !== "applicants") return [...items, { label: "Job" }];
    items.push({ label: "Job", href: `${jobsHref}/${jobId}` });
    if (!applicant) return [...items, { label: "Applicants" }];
    return [
      ...items,
      { label: "Applicants", href: `${jobsHref}/${jobId}/applicants` },
      { label: applicant === "compare" ? "Compare" : "Applicant" },
    ];
  }

  if (first === "settings" && parts[1] === "workspaces") {
    return [
      ...items,
      { label: "Settings", href: orgPath(orgSlug, "settings") },
      { label: workspaceName?.trim() || "Workspace" },
    ];
  }

  items.push({ label: SECTION_LABELS[first] ?? first });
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
  const { workspaceId } = useParams<{ workspaceId?: string }>();
  const workspaceName = org?.workspaces?.find(
    (workspace) => workspace.id === workspaceId,
  )?.name;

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
