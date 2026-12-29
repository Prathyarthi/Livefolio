"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  useParams,
  usePathname,
  useRouter,
  useSearchParams,
} from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import {
  LayoutDashboard,
  Briefcase,
  Building2,
  Settings,
  LogOut,
  User,
  PanelLeft,
  ArrowLeft,
  Plus,
  CreditCard,
  Users,
  BadgeCheck,
  Bot,
  ExternalLink,
  Search,
  Workflow,
  ChartNoAxesColumn,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Kbd } from "@/components/ui/kbd";
import { ThemeToggle } from "@/components/theme-toggle";
import { LogoMark } from "@/components/logo";
import { siteConfig } from "@/lib/site";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupLabel,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { useOrganization } from "@/features/organization/api/use-organization";
import { useJobSearch } from "@/features/jobs/api/use-job-board";
import { StatusDot } from "@/features/jobs/components/job-bits";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { CompanyBreadcrumbs } from "@/features/organization/components/company-breadcrumb";
import { JobSearchDialog } from "@/features/organization/components/job-search-dialog";
import { WorkspaceSwitcher } from "@/features/organization/components/workspace-switcher";
import { OrgLogo } from "@/features/organization/components/org-logo";
import {
  agentPath,
  agentsPath,
  jobPath,
  newJobPath,
  orgDashboardPath,
  orgJobsPath,
  orgPath,
  orgPublicPath,
  reportsPath,
  workflowPath,
} from "@/features/organization/lib/paths";
import { stripRichTextToPlain } from "@/lib/rich-text";

type NavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
};

function CompanySidebar({
  orgSlug,
  onSearch,
}: {
  orgSlug: string;
  onSearch: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const requestedWorkspace = useSearchParams().get("workspace");
  const { data: session } = useSession();
  const { data: org } = useOrganization(orgSlug);
  const user = session?.user;
  const { state, toggleSidebar, isMobile, setOpenMobile } = useSidebar();
  const isCollapsed = state === "collapsed";

  const workspaces = org?.workspaces ?? [];
  const hasWorkspace = workspaces.length > 0;
  const canManageCompany = Boolean(org?.permissions.manageOrganization);

  // The workspace filter lives in the URL of the pages that use it. Remembering
  // it here keeps the choice while someone visits a page that has no filter.
  const filterable = ["dashboard", "jobs", "reports"].some(
    (page) => pathname === orgPath(orgSlug, page),
  );
  const [remembered, setRemembered] = useState<string | null>(null);
  if (filterable && remembered !== requestedWorkspace) {
    setRemembered(requestedWorkspace);
  }
  const workspaceId =
    workspaces.find(
      (workspace) =>
        workspace.id === (filterable ? requestedWorkspace : remembered),
    )?.id ?? null;

  const { data: recent } = useJobSearch(
    orgSlug,
    { filters: { workspace: workspaceId }, sort: "activity", pageSize: 5 },
    { enabled: hasWorkspace },
  );

  function closeMobile() {
    if (isMobile) setOpenMobile(false);
  }

  function changeWorkspace(id: string | null) {
    setRemembered(id);
    closeMobile();
    if (filterable && pathname !== orgPath(orgSlug, "dashboard")) {
      // Keep the other filters and the chosen view, but start from page one.
      const params = new URLSearchParams(window.location.search);
      params.delete("page");
      if (id) params.set("workspace", id);
      else params.delete("workspace");
      const query = params.toString();
      router.push(query ? `${pathname}?${query}` : pathname);
      return;
    }
    router.push(orgDashboardPath(orgSlug, id));
  }

  const orgHome = orgDashboardPath(orgSlug, workspaceId);
  const paidOnly = org?.planTier === "free" ? "Pro" : undefined;
  const nav: NavItem[] = [
    { title: "Overview", href: orgHome, icon: LayoutDashboard },
    ...(hasWorkspace
      ? [
          {
            title: "Jobs",
            href: orgJobsPath(orgSlug, workspaceId),
            icon: Briefcase,
          },
          {
            title: "Talent",
            href: orgPath(orgSlug, "talent"),
            icon: Users,
            badge: paidOnly,
          },
          // The hiring agent is listed on the agents page, which not everyone can open.
          org?.permissions.manageJobs
            ? { title: "Agents", href: agentsPath(orgSlug), icon: Bot, badge: paidOnly }
            : { title: "Hiring agent", href: agentPath(orgSlug, workspaceId), icon: Bot },
        ]
      : []),
    ...(hasWorkspace && org?.permissions.manageWorkflows
      ? [{ title: "Workflows", href: workflowPath(orgSlug), icon: Workflow, badge: paidOnly }]
      : []),
    ...(hasWorkspace && org?.permissions.viewReports
      ? [
          {
            title: "Reports",
            href: reportsPath(orgSlug, workspaceId),
            icon: ChartNoAxesColumn,
            badge: paidOnly,
          },
        ]
      : []),
    { title: "Settings", href: orgPath(orgSlug, "settings"), icon: Settings },
    ...(canManageCompany
      ? [
          {
            title: "Billing",
            href: orgPath(orgSlug, "billing"),
            icon: CreditCard,
          },
        ]
      : []),
  ];

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-16 justify-center border-b border-border-default">
        {isCollapsed && !isMobile ? (
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleSidebar}
            className="group/logo relative mx-auto size-9"
            aria-label="Open sidebar"
          >
            <LogoMark className="size-8 shrink-0 transition-opacity duration-150 group-hover/logo:opacity-0" />
            <PanelLeft
              className="absolute size-5 text-text-primary opacity-0 transition-opacity duration-150 group-hover/logo:opacity-100"
              aria-hidden
            />
          </Button>
        ) : (
          <div className="flex min-w-0 items-center gap-1 px-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
            <Link
              href={orgHome}
              onClick={closeMobile}
              className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden"
            >
              {org?.logoUrl ? (
                <OrgLogo
                  name={org.name}
                  logoUrl={org.logoUrl}
                  brandColor={org.brandColor}
                  size="sm"
                  className="ring-0"
                />
              ) : (
                <LogoMark className="h-8 w-8 shrink-0" />
              )}
              <span className="min-w-0 group-data-[collapsible=icon]:hidden">
                <span className="flex min-w-0 items-center gap-1 text-sm font-semibold text-text-primary">
                  <span className="truncate">{org?.name ?? "Organization"}</span>
                  {org?.verified ? (
                    <BadgeCheck className="size-3.5 shrink-0 text-brand-secondary" aria-label="Verified company" />
                  ) : null}
                </span>
                <span className="block text-xs text-text-muted">Hiring</span>
              </span>
            </Link>
            <a
              href={orgPublicPath(orgSlug)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-sidebar-accent hover:text-text-primary group-data-[collapsible=icon]:hidden"
              aria-label="Open public company page"
              title="Public page"
              onClick={(e) => e.stopPropagation()}
            >
              <ExternalLink className="size-3.5" />
            </a>
            {!isMobile ? (
              <SidebarTrigger className="size-8 shrink-0" />
            ) : null}
          </div>
        )}
      </SidebarHeader>

      <SidebarContent className="gap-1">
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1.5">
              {hasWorkspace ? (
                <>
                  <SidebarMenuItem>
                    <WorkspaceSwitcher
                      orgSlug={orgSlug}
                      workspaces={workspaces}
                      workspaceId={workspaceId}
                      onChange={changeWorkspace}
                      canCreate={canManageCompany}
                    />
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      tooltip="Search jobs"
                      onClick={() => {
                        closeMobile();
                        onSearch();
                      }}
                      className="text-text-secondary"
                    >
                      <Search aria-hidden />
                      <span className="flex-1">Search jobs</span>
                      <Kbd className="hidden group-data-[collapsible=icon]:hidden md:inline-flex">
                        ⌘K
                      </Kbd>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </>
              ) : null}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup className="py-0">
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              {nav.map(({ title, href, icon: Icon, badge }) => {
                const path = href.split("?")[0];
                const active =
                  pathname === path ||
                  pathname.startsWith(`${path}/`) ||
                  (path === agentsPath(orgSlug) && pathname === agentPath(orgSlug));
                return (
                  <SidebarMenuItem key={title}>
                    <SidebarMenuButton asChild isActive={active} tooltip={title}>
                      <Link
                        href={href}
                        onClick={closeMobile}
                        aria-current={active ? "page" : undefined}
                      >
                        <Icon aria-hidden />
                        <span>{title}</span>
                        {badge ? (
                          <Badge
                            variant="neutral"
                            className="ml-auto h-5 text-[10px] group-data-[collapsible=icon]:hidden"
                          >
                            {badge}
                          </Badge>
                        ) : null}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {hasWorkspace ? (
          <SidebarGroup className="group-data-[collapsible=icon]:hidden">
            <SidebarGroupLabel>Recent jobs</SidebarGroupLabel>
            <SidebarGroupAction asChild title="New job">
              <Link
                href={newJobPath(orgSlug, workspaceId)}
                onClick={closeMobile}
                aria-label="New job"
              >
                <Plus aria-hidden />
              </Link>
            </SidebarGroupAction>
            <SidebarGroupContent>
              <SidebarMenu className="gap-0.5">
                {recent?.jobs.map((job) => {
                  const href = jobPath(orgSlug, job.id);
                  return (
                    <SidebarMenuItem key={job.id}>
                      <SidebarMenuButton
                        asChild
                        isActive={
                          pathname === href || pathname.startsWith(`${href}/`)
                        }
                      >
                        <Link href={href} onClick={closeMobile}>
                          <StatusDot status={job.status} />
                          <span className="truncate">
                            {stripRichTextToPlain(job.title)}
                          </span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
                {recent && recent.jobs.length === 0 ? (
                  <p className="px-2 py-1 text-xs text-text-muted">
                    Jobs you add will show up here.
                  </p>
                ) : null}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ) : null}
      </SidebarContent>

      <SidebarFooter className="gap-1 border-t border-sidebar-border">
        <SidebarMenu className="gap-0.5">
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="All companies">
              <Link href="/company" onClick={closeMobile}>
                <Building2 aria-hidden />
                <span>All companies</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="Your Livefolio">
              <Link href="/dashboard" onClick={closeMobile}>
                <ArrowLeft aria-hidden />
                <span>Your Livefolio</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <div className="flex items-center gap-2 rounded-md p-2 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:gap-1.5 group-data-[collapsible=icon]:p-1">
          <Avatar className="h-8 w-8 shrink-0 group-data-[collapsible=icon]:h-8 group-data-[collapsible=icon]:w-8">
            <AvatarImage src={user?.avatar} alt="" />
            <AvatarFallback className="bg-brand-light text-brand-dark">
              {user?.name?.charAt(0)?.toUpperCase() ?? (
                <User className="h-4 w-4" aria-hidden />
              )}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
            <p className="truncate text-sm font-medium text-text-primary">
              {user?.name ?? "User"}
            </p>
            <p className="truncate text-xs text-text-muted">{user?.email}</p>
          </div>
          <div className="flex shrink-0 items-center gap-0.5 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:gap-1">
            <NotificationBell className="size-8 group-data-[collapsible=icon]:size-8" />
            <ThemeToggle className="size-8 group-data-[collapsible=icon]:size-8" />
            <Button
              variant="ghost"
              size="icon-sm"
              className="group-data-[collapsible=icon]:size-8"
              aria-label="Sign out"
              onClick={() => signOut({ callbackUrl: "/" })}
            >
              <LogOut
                className="h-4 w-4 group-data-[collapsible=icon]:h-5 group-data-[collapsible=icon]:w-5"
                aria-hidden
              />
            </Button>
          </div>
        </div>
        <p className="px-1 text-[10px] text-text-muted group-data-[collapsible=icon]:hidden">
          Powered by {siteConfig.name}
        </p>
      </SidebarFooter>
    </Sidebar>
  );
}

export function CompanyShell({ children }: { children: React.ReactNode }) {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const { data: org } = useOrganization(orgSlug);
  const [searching, setSearching] = useState(false);
  const canSearch = Boolean(org?.workspaces.length);
  const openSearch = () => setSearching(true);

  // Dialogs and menus render outside the shell, so they take the hiring styles
  // from the body.
  useEffect(() => {
    document.body.dataset.hiring = "";
    return () => {
      delete document.body.dataset.hiring;
    };
  }, []);

  useEffect(() => {
    if (!canSearch) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      setSearching((open) => !open);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canSearch]);

  useEffect(() => {
    document.body.dataset.hiring = "company";
    return () => {
      delete document.body.dataset.hiring;
    };
  }, []);

  if (!orgSlug) return null;

  return (
    <SidebarProvider
      className="hiring-app"
      style={
        {
          "--sidebar-width": "16rem",
          "--sidebar-width-icon": "3rem",
        } as React.CSSProperties
      }
    >
      <CompanySidebar orgSlug={orgSlug} onSearch={openSearch} />
      <SidebarInset className="relative min-w-0 overflow-x-clip bg-surface-base">
        <CompanyHeader canSearch={canSearch} onSearch={openSearch} />
        <CompanyBreadcrumbs orgSlug={orgSlug} />
        <main className="relative z-[1] flex min-h-0 min-w-0 flex-1 flex-col overflow-x-clip">
          {children}
        </main>
      </SidebarInset>
      <JobSearchDialog
        orgSlug={orgSlug}
        open={searching}
        onOpenChange={setSearching}
      />
    </SidebarProvider>
  );
}

function CompanyHeader({
  canSearch,
  onSearch,
}: {
  canSearch: boolean;
  onSearch: () => void;
}) {
  return (
    <header className="glass-nav sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 px-4 md:hidden">
      <SidebarTrigger className="size-9" />
      <span className="text-sm font-medium text-text-primary">Hiring</span>
      <div className="ml-auto flex items-center gap-1">
        {canSearch ? (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Search jobs"
            onClick={onSearch}
          >
            <Search aria-hidden />
          </Button>
        ) : null}
        <NotificationBell className="size-9" />
        <ThemeToggle className="size-9" />
      </div>
    </header>
  );
}