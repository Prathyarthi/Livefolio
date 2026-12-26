"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { BadgeCheck, Building2 } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RichText } from "@/components/rich-text";
import { RichTextEditor } from "@/components/rich-text-editor";
import {
  checkOrganizationSlug,
  useCreateOrganization,
  useOrganizations,
} from "@/features/organization/api/use-organization";
import { isValidOrgSlug, sanitizeHiringSlug } from "@/features/jobs/lib/slug";
import { OrgLogo } from "@/features/organization/components/org-logo";
function getOrgSlugInlineError(slug: string): string | null {
  if (!slug) return null;
  if (slug.length < 2) return "Slug must be at least 2 characters";
  if (!isValidOrgSlug(slug)) return "This slug is invalid or reserved";
  return null;
}

export function CompanyIndexPage() {
  const router = useRouter();
  const { data: orgs, isLoading } = useOrganizations();
  const createOrg = useCreateOrganization();

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [checkingSlug, setCheckingSlug] = useState(false);
  const [slugTaken, setSlugTaken] = useState(false);

  const slugPreview = useMemo(
    () => slug || (name ? sanitizeHiringSlug(name) : ""),
    [slug, name],
  );
  const slugFormatError = useMemo(
    () => getOrgSlugInlineError(slugPreview),
    [slugPreview],
  );
  const slugInlineError =
    slugFormatError ??
    (slugTaken ? "This organization slug is already in use" : null);
  const canCreate =
    Boolean(name.trim()) &&
    Boolean(slugPreview) &&
    !slugFormatError &&
    !slugTaken &&
    !checkingSlug &&
    !createOrg.isPending;

  useEffect(() => {
    if (!showCreate) return;

    if (!slugPreview || slugFormatError) {
      setSlugTaken(false);
      setCheckingSlug(false);
      return;
    }

    let cancelled = false;
    setCheckingSlug(true);
    setSlugTaken(false);

    const timer = setTimeout(() => {
      void checkOrganizationSlug(slugPreview)
        .then((result) => {
          if (!cancelled) setSlugTaken(!result.available);
        })
        .catch(() => {
          if (!cancelled) setSlugTaken(false);
        })
        .finally(() => {
          if (!cancelled) setCheckingSlug(false);
        });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [showCreate, slugPreview, slugFormatError]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface-base">
        <Spinner className="size-8 text-brand-primary" />
      </div>
    );
  }

  async function handleCreate() {
    if (!name.trim()) {
      toast.error("Company name is required");
      return;
    }
    if (slugInlineError) {
      toast.error(slugInlineError);
      return;
    }
    try {
      const result = await createOrg.mutateAsync({
        name: name.trim(),
        slug: slugPreview || undefined,
        description: description.trim() || undefined,
      });
      toast.success("Organization created");
      router.push(`/company/${result.organization.slug}/dashboard`);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to create company";
      if (message.toLowerCase().includes("slug is already in use")) {
        setSlugTaken(true);
        return;
      }
      const upgradeSlug =
        error &&
        typeof error === "object" &&
        "upgradeOrgSlug" in error &&
        typeof (error as { upgradeOrgSlug?: unknown }).upgradeOrgSlug === "string"
          ? (error as { upgradeOrgSlug: string }).upgradeOrgSlug
          : null;
      toast.error(
        message,
        upgradeSlug
          ? {
              action: {
                label: "Upgrade",
                onClick: () => router.push(`/company/${upgradeSlug}/billing`),
              },
            }
          : undefined,
      );
    }
  }

  return (
    <div className="min-h-screen bg-surface-base">
      <div className="mx-auto w-full max-w-2xl space-y-8 px-6 py-16">
        <header className="space-y-2">
          <p className="font-mono text-xs uppercase tracking-wider text-text-secondary">Hiring</p>
          <h1 className="text-2xl font-semibold tracking-tight text-text-primary md:text-3xl">Organizations</h1>
          <p className="text-body-sm text-text-secondary">
            Create an organization to post jobs. Workspaces inside it keep
            different roles separate. Billing is on the organization.
          </p>
        </header>

        {orgs && orgs.length > 0 ? (
          <ul className="divide-y divide-border-default overflow-hidden rounded-[var(--radius-lg)] border border-border-default bg-surface-raised">
            {orgs.map(({ organization, role }) => (
              <li key={organization.id}>
                <Link
                  href={`/company/${organization.slug}/dashboard`}
                  className="flex items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-surface-sunken/50"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <OrgLogo
                      name={organization.name}
                      logoUrl={organization.logoUrl}
                      brandColor={organization.brandColor}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="flex min-w-0 items-center gap-1.5 font-medium text-text-primary">
                        <span className="truncate">
                          <RichText as="span" text={organization.name} />
                        </span>
                        {organization.verified ? (
                          <BadgeCheck className="size-4 shrink-0 text-brand-secondary" aria-label="Verified company" />
                        ) : null}
                      </p>
                      <p className="text-body-sm text-text-secondary">
                        {role} · {organization._count?.jobs ?? 0} jobs
                      </p>
                    </div>
                  </div>
                  <span className="text-body-sm text-brand-primary">Open</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center rounded-[var(--radius-lg)] border border-border-default bg-surface-raised px-6 py-10 text-center">
            <Building2 className="mx-auto h-8 w-8 text-text-muted" />
            <h2 className="mt-3 text-h3 text-text-primary">
              No organization yet
            </h2>
            <p className="mt-1 text-body-sm text-text-secondary">
              Set up an organization to start posting jobs.
            </p>
          </div>
        )}

        {!showCreate ? (
          <Button onClick={() => setShowCreate(true)}>
            Create an organization
          </Button>
        ) : (
          <div className="space-y-6 rounded-[var(--radius-lg)] border border-border-default bg-surface-raised p-4 md:p-8">
            <h2 className="text-h3 text-text-primary">New organization</h2>
            <div className="space-y-2">
              <Label htmlFor="company-name">Organization name</Label>
              <RichTextEditor
                id="company-name"
                singleLine
                value={name}
                onChange={setName}
                placeholder="Acme Inc."
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="company-slug">Organization slug</Label>
              <Input
                id="company-slug"
                value={slug}
                onChange={(e) => setSlug(sanitizeHiringSlug(e.target.value))}
                placeholder={slugPreview || "acme"}
                aria-invalid={Boolean(slugInlineError)}
              />
              <p className="text-xs text-text-muted">
                Organization path: /company/{slugPreview || "…"}
              </p>
              {checkingSlug ? (
                <p className="text-xs text-text-muted">Checking availability…</p>
              ) : null}
              {slugInlineError ? (
                <p className="text-xs text-destructive">{slugInlineError}</p>
              ) : null}
              {!checkingSlug &&
              !slugInlineError &&
              slugPreview &&
              isValidOrgSlug(slugPreview) ? (
                <p className="text-xs text-emerald-600">Slug is available</p>
              ) : null}
            </div>
            <div className="space-y-2">
              <Label htmlFor="company-desc">About</Label>
              <RichTextEditor
                id="company-desc"
                value={description}
                onChange={setDescription}
                minHeight="7rem"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={handleCreate} disabled={!canCreate}>
                Create organization
              </Button>
              <Button variant="ghost" onClick={() => setShowCreate(false)}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        <p className="text-body-sm text-text-muted">
          Looking for your personal Livefolio?{" "}
          <Link href="/dashboard" className="text-brand-primary underline">
            Go to dashboard
          </Link>
        </p>
      </div>
    </div>
  );
}
