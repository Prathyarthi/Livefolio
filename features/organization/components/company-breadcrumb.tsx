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
import { useJob } from "@/features/jobs/api/use-jobs";
import { useOrganization } from "@/features/organization/api/use-organization";
import {
  agentsPath,
  orgDashboardPath,
  orgJobsPath,
  orgPath,
  settingsPath,
  workflowPath,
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

/** Company and section. */
const TOP_LEVEL_CRUMBS = 2;

const SECTION_LABELS: Record<string, string> = {
  settings: "Settings",
  billing: "Billing",
  talent: "Talent",
  agent: "Hiring agent",
  agents: "Agents",
  workflows: "Workflows",
  reports: "Reports",
};

const JOB_SECTION_LABELS: Record<string, string> = {
  tasks: "Tasks",
  activity: "Activity",
  agents: "Agents",
  workflows: "Workflows",
  edit: "Edit",
};

export function buildHiringCrumbs({
  pathname,
  orgSlug,
  orgName,
  workspaceName,
  jobTitle,
}: {
  pathname: string;
  orgSlug: string;
  orgName: string;
  workspaceName?: string | null;
  jobTitle?: string | null;
}): HiringCrumb[] {
  const base = orgPath(orgSlug);
  const dashboardHref = orgDashboardPath(orgSlug);
  const items: HiringCrumb[] = [];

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
    items.push({ label: "Overview" });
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
    const job = jobTitle?.trim() || "Job";
    if (!section) return [...items, { label: job }];
    items.push({ label: job, href: `${jobsHref}/${jobId}` });
    if (section !== "applicants") {
      return [...items, { label: JOB_SECTION_LABELS[section] ?? section }];
    }
    if (!applicant) return [...items, { label: "Candidates" }];
    return [
      ...items,
      { label: "Candidates", href: `${jobsHref}/${jobId}/applicants` },
      { label: applicant === "compare" ? "Compare" : "Candidate" },
    ];
  }

  if (first === "settings" && parts[1] === "workspaces" && parts[2]) {
    return [
      ...items,
      { label: "Settings", href: settingsPath(orgSlug) },
      { label: "Workspaces", href: settingsPath(orgSlug, "workspaces") },
      { label: workspaceName?.trim() || "Workspace" },
    ];
  }

  if (first === "workflows" && parts[1]) {
    return [
      ...items,
      { label: "Workflows", href: workflowPath(orgSlug) },
      { label: parts[1] === "new" ? "New" : "Edit" },
    ];
  }

  if (first === "agents" && parts[1]) {
    const agents = { label: "Agents", href: agentsPath(orgSlug) };
    if (parts[1] === "new") return [...items, agents, { label: "New" }];
    if (!parts[2]) return [...items, agents, { label: "Agent" }];
    return [
      ...items,
      agents,
      { label: "Agent", href: agentsPath(orgSlug, parts[1]) },
      { label: "Edit" },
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
  const { workspaceId, jobId } = useParams<{ workspaceId?: string; jobId?: string }>();
  const { data: job } = useJob(jobId);
  const jobTitle =
    job?.organization.slug === orgSlug ? stripRichTextToPlain(job.title) : null;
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
        jobTitle,
      }),
    [pathname, orgSlug, orgName, workspaceName, jobTitle],
  );

  // On a top-level page the title already says where you are.
  if (items.length <= TOP_LEVEL_CRUMBS) return null;

  return (
    <div
      className={cn(
        "flex h-11 shrink-0 items-center px-4 pt-3 md:px-8",
        className,
      )}
    >
      <HiringBreadcrumb items={items} />
    </div>
  );
}
