"use client";

import { PageSkeleton } from "@/features/organization/components/workspace-ui";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ExternalLink, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { RichTextEditor } from "@/components/rich-text-editor";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useOrganization,
  useUpdateOrganization,
} from "@/features/organization/api/use-organization";
import { CompanyTeamSection } from "@/features/organization/components/company-team-section";
import { OrgBrandingImageField } from "@/features/organization/components/org-branding-field";
import { useOrgJobs } from "@/features/jobs/api/use-jobs";
import { CompanyVerificationSection } from "@/features/verification/components/company-verification-section";
import {
  COMPANY_INDUSTRIES,
  companyProfileGapLabels,
  emptySocialLink,
  isCompanyProfileComplete,
  normalizeCompanySocialLinks,
  type CompanySocialLink,
} from "@/features/organization/lib/company-profile";

export default function CompanySettingsPage() {
  const params = useParams<{ orgSlug: string }>();
  const orgSlug = params.orgSlug;
  const { data: org, isLoading } = useOrganization(orgSlug);
  const { data: jobs } = useOrgJobs(orgSlug);
  const updateOrg = useUpdateOrganization(orgSlug);

  const previewJob = useMemo(
    () =>
      (jobs ?? []).find(
        (job) => job.status === "published" || job.status === "paused",
      ) ?? null,
    [jobs],
  );

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [address, setAddress] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [industry, setIndustry] = useState("");
  const [productsServices, setProductsServices] = useState("");
  const [additionalInfo, setAdditionalInfo] = useState("");
  const [socialLinks, setSocialLinks] = useState<CompanySocialLink[]>([
    emptySocialLink(),
  ]);
  const [logoUrl, setLogoUrl] = useState("");
  const [bannerUrl, setBannerUrl] = useState("");
  const [brandColor, setBrandColor] = useState("");

  useEffect(() => {
    if (!org) return;
    setName(org.name);
    setEmail(org.email ?? "");
    setPhone(org.phone ?? "");
    setWebsiteUrl(org.websiteUrl ?? "");
    setAddress(org.address ?? "");
    setLocation(org.location ?? "");
    setDescription(org.description ?? "");
    setIndustry(org.industry ?? "");
    setProductsServices(org.productsServices ?? "");
    setAdditionalInfo(org.additionalInfo ?? "");
    const links = normalizeCompanySocialLinks(org.socialLinks);
    setSocialLinks(links.length > 0 ? links : [emptySocialLink()]);
    setLogoUrl(org.logoUrl ?? "");
    setBannerUrl(org.bannerUrl ?? "");
    setBrandColor(org.brandColor ?? "");
  }, [org]);

  const profileDraft = {
    name,
    email,
    phone,
    websiteUrl,
    address,
    description,
    industry,
    productsServices,
    socialLinks,
  };

  if (isLoading || !org) {
    return <PageSkeleton />;
  }

  async function handleSaveDetails() {
    try {
      await updateOrg.mutateAsync({
        name: name.trim(),
        email: email.trim() || null,
        phone: phone.trim() || null,
        websiteUrl: websiteUrl.trim() || null,
        address: address.trim() || null,
        location: location.trim() || null,
        description: description.trim() || null,
        industry: industry.trim() || null,
        productsServices: productsServices.trim() || null,
        additionalInfo: additionalInfo.trim() || null,
        socialLinks: normalizeCompanySocialLinks(socialLinks).filter(
          (link) => link.platform && link.url,
        ),
      });
      toast.success("Company details saved");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to save settings",
      );
    }
  }

  async function handleSaveBranding() {
    try {
      await updateOrg.mutateAsync({
        logoUrl: logoUrl.trim() || null,
        bannerUrl: bannerUrl.trim() || null,
        brandColor: brandColor.trim() || null,
      });
      toast.success("Branding saved");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to save branding",
      );
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-8 p-4 md:p-8">
      <Button variant="ghost" size="sm" asChild className="-ml-2">
        <Link href={`/company/${orgSlug}`}>← Back to overview</Link>
      </Button>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="font-mono text-xs uppercase tracking-wider text-text-secondary">
            Settings
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-text-primary md:text-3xl">
            Company settings
          </h1>
          <p className="text-body-sm text-text-secondary">
            Company details are required before publishing a job. Branding is
            optional and shows on public job pages.
          </p>
        </div>
        {previewJob ? (
          <Button variant="outline" asChild>
            <Link href={`/jobs/${previewJob.slug}`} target="_blank">
              <ExternalLink className="h-4 w-4" />
              View public page
            </Link>
          </Button>
        ) : (
          <Button variant="outline" asChild>
            <Link
              href={
                org.workspaces[0]
                  ? `/company/${orgSlug}/${org.workspaces[0].slug}/jobs/new`
                  : `/company/${orgSlug}`
              }
            >
              Create a job
            </Link>
          </Button>
        )}
      </header>

      {!org.permissions.manageOrganization ? (
        <p className="text-body-sm text-text-secondary">
          Only owners and admins can edit company settings.
        </p>
      ) : (
        <div className="space-y-6">
          <section className="space-y-5 rounded-[var(--radius-lg)] border border-border-default bg-surface-raised p-4 md:p-8">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold tracking-tight text-text-primary">
                Company details
              </h2>
              <p className="text-body-sm text-text-secondary">
                {isCompanyProfileComplete(profileDraft)
                  ? "Required before job publish. Looking good — you can publish jobs."
                  : `Required before job publish. Still need ${companyProfileGapLabels(profileDraft).join(", ")}.`}
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="name">Company name</Label>
              <RichTextEditor
                id="name"
                singleLine
                value={name}
                onChange={setName}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="email">Company email</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="hello@example.com"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone">Company phone</Label>
                <Input
                  id="phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 9900856780"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="website">Company domain</Label>
              <Input
                id="website"
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="example.com"
              />
              <p className="text-xs text-text-muted">
                Enter the bare domain (e.g. example.com). https:// is optional
                and will be removed for verification matching.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="address">Company address</Label>
              <Textarea
                id="address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                rows={3}
                placeholder="Street, city, country"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="location">HQ / location label</Label>
              <RichTextEditor
                id="location"
                singleLine
                value={location}
                onChange={setLocation}
              />
              <p className="text-xs text-text-muted">
                Short label shown on public job pages (e.g. Bangalore / Remote).
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="description">Company description</Label>
              <RichTextEditor
                id="description"
                value={description}
                onChange={setDescription}
                minHeight="8rem"
              />
            </div>

            <div className="space-y-2">
              <Label>Industry</Label>
              <Select value={industry || undefined} onValueChange={setIndustry}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select industry" />
                </SelectTrigger>
                <SelectContent>
                  {COMPANY_INDUSTRIES.map((item) => (
                    <SelectItem key={item} value={item}>
                      {item}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="products">Products / services</Label>
              <Textarea
                id="products"
                value={productsServices}
                onChange={(e) => setProductsServices(e.target.value)}
                rows={4}
                placeholder="Briefly describe what your company does"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="additional">Additional information (optional)</Label>
              <Textarea
                id="additional"
                value={additionalInfo}
                onChange={(e) => setAdditionalInfo(e.target.value)}
                rows={3}
              />
              <p className="text-xs text-text-muted">
                Optional: share any additional relevant details about your
                company.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <Label>Social media links</Label>
                <p className="text-xs text-text-muted">
                  Add links to your company&apos;s social media profiles.
                </p>
              </div>
              <div className="space-y-3">
                {socialLinks.map((link, index) => (
                  <div
                    key={`social-${index}`}
                    className="grid gap-2 sm:grid-cols-[140px_1fr_auto]"
                  >
                    <Input
                      value={link.platform}
                      onChange={(e) =>
                        setSocialLinks((prev) =>
                          prev.map((item, i) =>
                            i === index
                              ? { ...item, platform: e.target.value }
                              : item,
                          ),
                        )
                      }
                      placeholder="Platform"
                    />
                    <Input
                      value={link.url}
                      onChange={(e) =>
                        setSocialLinks((prev) =>
                          prev.map((item, i) =>
                            i === index ? { ...item, url: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder="https://..."
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() =>
                        setSocialLinks((prev) =>
                          prev.length === 1
                            ? [emptySocialLink()]
                            : prev.filter((_, i) => i !== index),
                        )
                      }
                      aria-label="Remove social profile"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setSocialLinks((prev) => [...prev, emptySocialLink()])
                }
              >
                <Plus className="h-4 w-4" />
                Add social profile
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-border-default pt-6">
              <Button
                onClick={handleSaveDetails}
                disabled={updateOrg.isPending}
              >
                Save company details
              </Button>
            </div>
          </section>

          <section className="space-y-5 rounded-[var(--radius-lg)] border border-border-default bg-surface-raised p-4 md:p-8">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold tracking-tight text-text-primary">
                Branding
              </h2>
              <p className="text-body-sm text-text-secondary">
                Optional. Logo, banner, and color appear on public job pages.
              </p>
            </div>
            <div className="space-y-3">
              <OrgBrandingImageField
                orgSlug={orgSlug}
                orgId={org.id}
                kind="org_banner"
                imageUrl={bannerUrl}
                onImageUrlChange={setBannerUrl}
              />
              <OrgBrandingImageField
                orgSlug={orgSlug}
                orgId={org.id}
                kind="org_logo"
                imageUrl={logoUrl}
                onImageUrlChange={setLogoUrl}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="brand">Brand color</Label>
              <div className="flex items-center gap-2">
                <Input
                  id="brand"
                  value={brandColor}
                  onChange={(e) => setBrandColor(e.target.value)}
                  placeholder="#1a1a1a"
                />
                <span
                  aria-hidden
                  className="h-10 w-10 shrink-0 rounded-[var(--radius-md)] border border-border-default"
                  style={{
                    background: brandColor.trim() || "var(--brand-primary)",
                  }}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-border-default pt-6">
              <Button
                onClick={handleSaveBranding}
                disabled={updateOrg.isPending}
              >
                Save branding
              </Button>
              {previewJob ? (
                <Button variant="outline" asChild>
                  <Link href={`/jobs/${previewJob.slug}`} target="_blank">
                    <ExternalLink className="h-4 w-4" />
                    Preview branding
                  </Link>
                </Button>
              ) : null}
            </div>
            <CompanyVerificationSection
              orgSlug={orgSlug}
              websiteUrl={org.websiteUrl}
              verified={org.verified === true}
            />
          </section>
        </div>
      )}

      <CompanyTeamSection
        orgSlug={orgSlug}
        canManage={org.permissions.manageOrganization}
        viewerRole={org.role}
      />
    </div>
  );
}
