"use client";

import { useState } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  BadgeCheck,
  Eye,
  FileText,
  Globe,
  Link2,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  Search,
  ShieldCheck,
  Unlink,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePortfolio } from "@/features/portfolio/api/use-portfolio";
import {
  useConnectedPortfolio,
  useDisconnectPortfolio,
  useRefreshConnectedPortfolio,
  useSiteDetails,
} from "@/features/connected-portfolio/api/use-connected-portfolio";
import { formatCheckedAt } from "@/features/connected-portfolio/lib/format";
import { PLATFORM_LABELS } from "@/features/connected-portfolio/lib/url";
import {
  parsePortfolioSiteTab,
  type OwnerConnectedPortfolio,
  type PortfolioSiteTab,
} from "@/features/connected-portfolio/lib/types";
import { getPortfolioPublicUrl } from "@/lib/domain";
import { ConnectSiteForm } from "./connect-site-form";
import { PortfolioViewersPanel } from "./portfolio-viewers-panel";
import { PrimaryPortfolioChoice } from "./primary-portfolio-choice";
import { RemoteImage } from "./remote-image";
import { SiteDetailsPanel } from "./site-details-panel";
import { SitePreviewFrame } from "./site-preview-frame";
import { VerificationPanel } from "./verification-panel";

const FETCH_FAILURE_TITLE: Record<string, string> = {
  blocked: "Your site blocked our check",
  timeout: "Your site took too long to respond",
  failed: "We could not read your site",
};

function PageHeader({ actions }: { actions?: React.ReactNode }) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex flex-col gap-1">
        <p className="eyebrow uppercase">Portfolio site</p>
        <h1 className="text-h2 text-text-primary">Bring your own portfolio</h1>
        <p className="max-w-2xl text-body-sm text-text-secondary">
          Connect a portfolio you built elsewhere and keep it exactly as you designed it. Choose
          whether it or your Livefolio leads, verify you own it, and see who visits.
        </p>
      </div>
      {actions}
    </header>
  );
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <Skeleton className="h-56 w-full rounded-[var(--radius-lg)]" />
      <Skeleton className="h-9 w-80 max-w-full" />
      <Skeleton className="h-64 w-full rounded-[var(--radius-lg)]" />
    </div>
  );
}

const HOW_IT_WORKS: Array<{ icon: LucideIcon; title: string; body: string }> = [
  {
    icon: Link2,
    title: "Connect your link",
    body: "Read your experience, skills and projects from it in the Details tab, so you can apply to jobs right away. Nothing on your site changes.",
  },
  {
    icon: ShieldCheck,
    title: "Verify it is yours",
    body: "Add a meta tag or a link back to your Livefolio to earn the verified badge.",
  },
  {
    icon: Globe,
    title: "Choose what leads",
    body: "Make your site or your Livefolio the primary portfolio recruiters open first.",
  },
];

function ConnectEmptyState() {
  return (
    <Card className="overflow-hidden py-0">
      <div className="grid lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-6 p-6 md:p-8">
          <div className="flex flex-col gap-2">
            <h2 className="text-h3 text-text-primary">Connect your portfolio site</h2>
            <p className="text-body-sm text-text-secondary">
              Paste the link to the portfolio you want people to see. Your own domain works, and so
              does a public page on a site builder.
            </p>
          </div>
          <ConnectSiteForm autoFocus />
          <div className="flex flex-col gap-2">
            <p className="text-label uppercase text-text-secondary">Works with</p>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(PLATFORM_LABELS)
                .filter(([key]) => key !== "custom")
                .map(([key, label]) => (
                  <Badge key={key} variant="neutral">
                    {label}
                  </Badge>
                ))}
              <Badge variant="neutral">Your own domain</Badge>
            </div>
          </div>
        </div>
        <div className="border-t border-border-default bg-surface-sunken/60 p-6 md:p-8 lg:border-t-0 lg:border-l">
          <p className="text-label uppercase text-text-secondary">How it works</p>
          <ol className="mt-4 flex flex-col gap-5">
            {HOW_IT_WORKS.map(({ icon: Icon, title, body }, i) => (
              <li key={title} className="flex gap-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-border-default bg-surface-raised text-text-secondary">
                  <Icon className="size-4" aria-hidden />
                </span>
                <div className="flex flex-col gap-0.5">
                  <p className="text-body-sm font-medium text-text-primary">
                    <span className="sr-only">Step {i + 1}: </span>
                    {title}
                  </p>
                  <p className="text-xs text-text-secondary">{body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Card>
  );
}

function SiteSummaryCard({
  site,
  refreshing,
  onRetry,
  onVerifyClick,
}: {
  site: OwnerConnectedPortfolio;
  refreshing: boolean;
  onRetry: () => void;
  onVerifyClick: () => void;
}) {
  const failing = site.fetchStatus !== "ok" && site.fetchStatus !== "pending";
  const checked = formatCheckedAt(site.lastFetchedAt);
  const title = site.title?.trim() || site.hostname;

  return (
    <Card className="py-0">
      <div className="grid gap-0 md:grid-cols-[18rem_minmax(0,1fr)]">
        <div className="p-4 md:p-5 md:pr-0">
          <SitePreviewFrame hostname={site.hostname} imageUrl={site.previewImageUrl} />
        </div>
        <div className="flex min-w-0 flex-col gap-4 p-5 pt-1 md:p-6">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="neutral">{site.platformLabel}</Badge>
            {site.verified ? (
              <Badge variant="success">
                <BadgeCheck aria-hidden />
                Verified
              </Badge>
            ) : (
              <Badge variant="warning">Not verified</Badge>
            )}
            {site.isPrimary ? <Badge variant="brand">Primary portfolio</Badge> : null}
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="flex min-w-0 items-center gap-2 text-h3 text-text-primary">
              <RemoteImage
                src={site.faviconUrl}
                width={20}
                height={20}
                className="size-5 shrink-0 rounded-sm"
                fallback={null}
              />
              <span className="truncate">{title}</span>
            </h2>
            <a
              href={site.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-fit max-w-full items-center gap-1 text-body-sm text-text-secondary underline-offset-4 hover:text-brand-primary hover:underline"
            >
              <span className="truncate">{site.hostname}</span>
              <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
            </a>
            {site.description ? (
              <p className="line-clamp-2 text-body-sm text-text-secondary">{site.description}</p>
            ) : null}
          </div>

          {failing ? (
            <Alert variant="destructive">
              <AlertCircle aria-hidden />
              <AlertTitle className="line-clamp-none">
                {FETCH_FAILURE_TITLE[site.fetchStatus] ?? FETCH_FAILURE_TITLE.failed}
              </AlertTitle>
              <AlertDescription>
                <p>{site.fetchError ?? "Try again in a few minutes."}</p>
                <p>Your site still shows with the details from the last successful check.</p>
                <Button size="sm" variant="outline" className="mt-2" onClick={onRetry} disabled={refreshing}>
                  {refreshing ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          ) : (
            <p className="text-xs text-text-muted">
              {site.fetchStatus === "pending" || !checked ? "Waiting for the first check" : `Checked ${checked}`}
            </p>
          )}

          {!site.verified && !failing ? (
            <div className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-border-default bg-surface-sunken p-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-start gap-2 text-body-sm text-text-secondary">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-primary" aria-hidden />
                Verify ownership to show the verified badge to recruiters.
              </p>
              <Button size="sm" variant="secondary" onClick={onVerifyClick}>
                Verify now
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

const RECRUITER_FACTS = (site: OwnerConnectedPortfolio): Array<{ icon: LucideIcon; title: string; body: string }> => [
  {
    icon: Search,
    title: "Searchable by recruiters",
    body: "Applications you send through Livefolio are searchable by that company, including the details read from your site.",
  },
  {
    icon: FileText,
    title: "Attached to applications",
    body: site.isPrimary
      ? "As your primary portfolio, it goes with every application, along with the details we read from it."
      : "You choose whether to attach it each time you apply. When your Livefolio is empty, applications use the details we read from it.",
  },
  {
    icon: Eye,
    title: "Visits are counted",
    body: "Visits through your Livefolio link show up in Viewers, with the company when a recruiter is signed in.",
  },
];

function OverviewTab({ site, publicUrl }: { site: OwnerConnectedPortfolio; publicUrl: string | null }) {
  return (
    <div className="flex flex-col gap-6">
      <PrimaryPortfolioChoice site={site} />
      <Card>
        <CardHeader>
          <CardTitle>How recruiters see it</CardTitle>
          <CardDescription>
            {publicUrl ? (
              <>
                Check what visitors see at{" "}
                <a
                  href={publicUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-brand-primary underline-offset-4 hover:underline"
                >
                  your Livefolio link
                </a>
                .
              </>
            ) : (
              "Publish your Livefolio to give people a link to it."
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-4 md:grid-cols-3">
            {RECRUITER_FACTS(site).map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex flex-col gap-2">
                <span className="flex size-8 items-center justify-center rounded-[var(--radius-md)] bg-surface-sunken text-text-secondary">
                  <Icon className="size-4" aria-hidden />
                </span>
                <p className="text-body-sm font-medium text-text-primary">{title}</p>
                <p className="text-xs text-text-secondary">{body}</p>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

function SiteActions({
  site,
  refreshing,
  onRefresh,
  onChangeLink,
  onDisconnect,
}: {
  site: OwnerConnectedPortfolio;
  refreshing: boolean;
  onRefresh: () => void;
  onChangeLink: () => void;
  onDisconnect: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Button variant="outline" size="sm" onClick={onRefresh} disabled={refreshing}>
        {refreshing ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
        {refreshing ? "Refreshing…" : "Refresh"}
      </Button>
      <Button variant="outline" size="sm" asChild>
        <a href={site.url} target="_blank" rel="noopener noreferrer">
          <ArrowUpRight aria-hidden />
          Open site
        </a>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="More actions">
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuGroup>
            <DropdownMenuItem onSelect={onChangeLink}>
              <Link2 aria-hidden />
              Change link
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem variant="destructive" onSelect={onDisconnect}>
              <Unlink aria-hidden />
              Disconnect
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export function PortfolioSitePage({ initialTab }: { initialTab: PortfolioSiteTab }) {
  const { data: portfolio, isLoading: portfolioLoading } = usePortfolio();
  const { data: site, isLoading: siteLoading } = useConnectedPortfolio();
  const { data: siteDetails } = useSiteDetails(Boolean(site));
  const refresh = useRefreshConnectedPortfolio();
  const disconnect = useDisconnectPortfolio();
  const [tab, setTab] = useState<PortfolioSiteTab>(initialTab);
  const [changeOpen, setChangeOpen] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);

  const publicUrl =
    portfolio?.isPublished && portfolio.slug ? getPortfolioPublicUrl(portfolio.slug) : null;

  function selectTab(next: string) {
    const value = parsePortfolioSiteTab(next);
    setTab(value);
    const url = new URL(window.location.href);
    if (value === "overview") url.searchParams.delete("tab");
    else url.searchParams.set("tab", value);
    window.history.replaceState(null, "", url);
  }

  function handleRefresh() {
    refresh.mutate(undefined, {
      onSuccess: (result) => {
        if (result.fetch.ok) toast.success("Site refreshed");
        else toast.error("We could not read your site", { description: result.fetch.error ?? undefined });
      },
      onError: (e) => toast.error(e.message),
    });
  }

  function handleDisconnect() {
    disconnect.mutate(undefined, {
      onSuccess: () => {
        setDisconnectOpen(false);
        selectTab("overview");
        toast.success("Portfolio site disconnected");
      },
      onError: (e) => toast.error(e.message),
    });
  }

  const loading = portfolioLoading || siteLoading;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 py-2 md:py-6">
      <PageHeader
        actions={
          site ? (
            <SiteActions
              site={site}
              refreshing={refresh.isPending}
              onRefresh={handleRefresh}
              onChangeLink={() => setChangeOpen(true)}
              onDisconnect={() => setDisconnectOpen(true)}
            />
          ) : null
        }
      />

      {loading ? (
        <PageSkeleton />
      ) : !site ? (
        <ConnectEmptyState />
      ) : (
        <>
          <SiteSummaryCard
            site={site}
            refreshing={refresh.isPending}
            onRetry={handleRefresh}
            onVerifyClick={() => selectTab("verification")}
          />

          <Tabs value={tab} onValueChange={selectTab} className="flex flex-col gap-6">
            <TabsList variant="line" className="w-full justify-start border-b border-border-default">
              <TabsTrigger value="overview" className="flex-none">Overview</TabsTrigger>
              <TabsTrigger value="details" className="flex-none">
                Details
                {siteDetails?.status === "reading" ? (
                  <Loader2 className="size-3 animate-spin" aria-label="Reading" />
                ) : null}
              </TabsTrigger>
              <TabsTrigger value="verification" className="flex-none">
                Verification
                {!site.verified ? (
                  <span className="size-1.5 rounded-full bg-warning" aria-label="Not verified" />
                ) : null}
              </TabsTrigger>
              <TabsTrigger value="viewers" className="flex-none">Viewers</TabsTrigger>
            </TabsList>
            <TabsContent value="overview">
              <OverviewTab site={site} publicUrl={publicUrl} />
            </TabsContent>
            <TabsContent value="details">
              <SiteDetailsPanel />
            </TabsContent>
            <TabsContent value="verification">
              <VerificationPanel site={site} />
            </TabsContent>
            <TabsContent value="viewers">
              <PortfolioViewersPanel />
            </TabsContent>
          </Tabs>

          <Dialog open={changeOpen} onOpenChange={setChangeOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Change portfolio link</DialogTitle>
                <DialogDescription>
                  A new link starts a fresh check, so you will need to verify ownership again. Your
                  visit history is kept.
                </DialogDescription>
              </DialogHeader>
              <ConnectSiteForm
                initialUrl={site.url}
                submitLabel="Save link"
                successMessage="Portfolio link updated"
                autoFocus
                onDone={() => setChangeOpen(false)}
              />
            </DialogContent>
          </Dialog>

          <AlertDialog open={disconnectOpen} onOpenChange={setDisconnectOpen}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Disconnect {site.hostname}?</AlertDialogTitle>
                <AlertDialogDescription>
                  It will be removed from your Livefolio, recruiter search and future applications.
                  {site.isPrimary ? " Your Livefolio profile becomes your primary portfolio again." : ""}{" "}
                  Visit history and applications you already sent are kept.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={disconnect.isPending}>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  disabled={disconnect.isPending}
                  onClick={(e) => {
                    e.preventDefault();
                    handleDisconnect();
                  }}
                >
                  {disconnect.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                  Disconnect
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
    </div>
  );
}