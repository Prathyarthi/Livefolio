"use client";

import { BadgeCheck, Info, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useVerifyConnectedPortfolio } from "@/features/connected-portfolio/api/use-connected-portfolio";
import { formatCheckedAt } from "@/features/connected-portfolio/lib/format";
import type { OwnerConnectedPortfolio } from "@/features/connected-portfolio/lib/types";
import { CopyField } from "./copy-field";

/** Platforms that do not let people add their own <head> code. */
const LINK_ONLY_PLATFORMS = new Set(["behance", "dribbble", "notion"]);

const META_TAG_HINTS: Record<string, string> = {
  framer:
    "In Framer, open Site settings, then General, then Custom code. Paste the tag into the start of the <head> section and publish.",
  webflow:
    "In Webflow, open Site settings, then Custom code. Paste the tag into Head code, save, and publish. Custom code may need a paid site plan.",
  custom:
    "Paste the tag inside the <head> of the page you connected, usually your home page, then deploy the change.",
};

function Step({ n, title, children }: { n: number; title: string; children?: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-sunken font-mono text-xs text-text-secondary"
        aria-hidden
      >
        {n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
        <p className="text-body-sm font-medium text-text-primary">{title}</p>
        {children}
      </div>
    </li>
  );
}

export function VerificationPanel({ site }: { site: OwnerConnectedPortfolio }) {
  const verify = useVerifyConnectedPortfolio();
  const linkOnly = LINK_ONLY_PLATFORMS.has(site.platform);
  const checked = formatCheckedAt(site.lastFetchedAt);
  const verifiedSince = site.verifiedAt
    ? new Date(site.verifiedAt).toLocaleDateString(undefined, { dateStyle: "medium" })
    : null;

  function handleVerify() {
    verify.mutate(undefined, {
      onSuccess: (result) => {
        if (!result.fetch.ok) {
          toast.error("We could not read your site", {
            description: result.fetch.error ?? "Try again in a few minutes.",
          });
        } else if (result.verification?.found) {
          toast.success("Ownership verified");
        } else {
          toast.error("Not found yet", {
            description:
              "We could not find the tag or a link to your Livefolio. Make sure the change is published, then check again.",
          });
        }
      },
      onError: (e) => toast.error(e.message),
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Verify ownership</CardTitle>
        <CardDescription>
          Prove the site is yours to show a verified badge on your profile and to recruiters.
          Unverified sites are still shown, without the badge.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {site.verified ? (
          <Alert>
            <BadgeCheck className="text-success" aria-hidden />
            <AlertTitle>Ownership verified</AlertTitle>
            <AlertDescription>
              Verified {site.verifiedMethod === "meta" ? "with the meta tag" : "with a link to your Livefolio"}
              {verifiedSince ? ` since ${verifiedSince}` : ""}. Keep it on your site. We check again
              on every refresh, and removing it removes the badge.
            </AlertDescription>
          </Alert>
        ) : (
          <Alert>
            <Info aria-hidden />
            <AlertTitle>Not verified yet</AlertTitle>
            <AlertDescription>
              Choose one method below, publish the change on your site, then select Verify.
            </AlertDescription>
          </Alert>
        )}

        <Tabs defaultValue={linkOnly ? "link" : "meta"} className="flex flex-col gap-4">
          <TabsList className="w-full sm:w-fit">
            <TabsTrigger value="meta">Meta tag</TabsTrigger>
            <TabsTrigger value="link">Link to your Livefolio</TabsTrigger>
          </TabsList>

          <TabsContent value="meta">
            {linkOnly ? (
              <Alert className="mb-4">
                <Info aria-hidden />
                <AlertTitle className="line-clamp-none">
                  {site.platformLabel} does not support custom head code
                </AlertTitle>
                <AlertDescription>Use the link method instead.</AlertDescription>
              </Alert>
            ) : null}
            <ol className="flex flex-col gap-5">
              <Step n={1} title="Copy this tag">
                <CopyField id="verification-meta" label="Meta tag" value={site.verification.metaTag} />
              </Step>
              <Step n={2} title="Add it to your site's <head>">
                <p className="text-body-sm text-text-secondary">
                  {META_TAG_HINTS[site.platform] ?? META_TAG_HINTS.custom}
                </p>
              </Step>
              <Step n={3} title="Publish, then verify" />
            </ol>
          </TabsContent>

          <TabsContent value="link">
            {site.verification.profileUrl ? (
              <ol className="flex flex-col gap-5">
                <Step n={1} title="Copy your Livefolio link">
                  <CopyField id="verification-link" label="Profile link" value={site.verification.profileUrl} />
                </Step>
                <Step n={2} title="Link to it from the page you connected">
                  <p className="text-body-sm text-text-secondary">
                    Add it anywhere visible, such as your bio, footer or contact section. This
                    works on Behance, Dribbble and Notion.
                  </p>
                </Step>
                <Step n={3} title="Publish, then verify" />
              </ol>
            ) : (
              <Alert>
                <Info aria-hidden />
                <AlertTitle>Publish your Livefolio first</AlertTitle>
                <AlertDescription>
                  You need a public Livefolio link before you can add it to your site.
                </AlertDescription>
              </Alert>
            )}
          </TabsContent>
        </Tabs>
      </CardContent>
      <CardFooter className="flex-col items-stretch gap-3 border-t border-border-default sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-text-muted">
          {checked ? `Last checked ${checked}` : "Not checked yet"}
        </p>
        <Button onClick={handleVerify} disabled={verify.isPending}>
          {verify.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <ShieldCheck aria-hidden />}
          {verify.isPending ? "Checking…" : site.verified ? "Check again" : "Verify"}
        </Button>
      </CardFooter>
    </Card>
  );
}
