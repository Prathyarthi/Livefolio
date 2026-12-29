"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ExternalLink, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { RichTextEditor } from "@/components/rich-text-editor";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  useOrganization,
  useUpdateOrganization,
} from "@/features/organization/api/use-organization";
import { SettingsHeader } from "@/features/organization/components/settings-shell";
import {
  COMPANY_INDUSTRIES,
  companyProfileGapLabels,
  emptySocialLink,
  isCompanyProfileComplete,
  normalizeCompanySocialLinks,
} from "@/features/organization/lib/company-profile";
import { orgPublicPath } from "@/features/organization/lib/paths";

type Company = NonNullable<ReturnType<typeof useOrganization>["data"]>;

export function CompanyDetailsSettings({ orgSlug }: { orgSlug: string }) {
  const { data: org } = useOrganization(orgSlug);
  if (!org) return null;
  // Keyed so that a background refresh never overwrites what someone is typing.
  return <DetailsForm key={org.id} orgSlug={orgSlug} org={org} />;
}

function DetailsForm({ orgSlug, org }: { orgSlug: string; org: Company }) {
  const updateOrg = useUpdateOrganization(orgSlug);
  const [values, setValues] = useState(() => ({
    name: org.name,
    email: org.email ?? "",
    phone: org.phone ?? "",
    websiteUrl: org.websiteUrl ?? "",
    address: org.address ?? "",
    location: org.location ?? "",
    description: org.description ?? "",
    industry: org.industry ?? "",
    productsServices: org.productsServices ?? "",
    additionalInfo: org.additionalInfo ?? "",
  }));
  const [socialLinks, setSocialLinks] = useState(() => {
    const links = normalizeCompanySocialLinks(org.socialLinks);
    return links.length > 0 ? links : [emptySocialLink()];
  });
  const set = (field: keyof typeof values) => (value: string) =>
    setValues((current) => ({ ...current, [field]: value }));
  const draft = { ...values, socialLinks };

  async function save(event: FormEvent) {
    event.preventDefault();
    const text = (value: string) => value.trim() || null;
    try {
      await updateOrg.mutateAsync({
        name: values.name.trim(),
        email: text(values.email),
        phone: text(values.phone),
        websiteUrl: text(values.websiteUrl),
        address: text(values.address),
        location: text(values.location),
        description: text(values.description),
        industry: text(values.industry),
        productsServices: text(values.productsServices),
        additionalInfo: text(values.additionalInfo),
        socialLinks: normalizeCompanySocialLinks(socialLinks).filter(
          (link) => link.platform && link.url,
        ),
      });
      toast.success("Company details saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save company details");
    }
  }

  function changeLink(index: number, changes: { platform?: string; url?: string }) {
    setSocialLinks((links) =>
      links.map((link, at) => (at === index ? { ...link, ...changes } : link)),
    );
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-8">
      <SettingsHeader
        title="Company details"
        description={
          isCompanyProfileComplete(draft)
            ? "Shown on your public company page and job listings."
            : `Before you can publish a job, add ${companyProfileGapLabels(draft).join(", ")}.`
        }
        action={
          <Button variant="outline" size="sm" asChild>
            <Link href={orgPublicPath(orgSlug)} target="_blank">
              <ExternalLink data-icon="inline-start" aria-hidden />
              View public page
            </Link>
          </Button>
        }
      />

      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="name">Company name</FieldLabel>
          <RichTextEditor id="name" singleLine value={values.name} onChange={set("name")} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="industry">Industry</FieldLabel>
            <Select value={values.industry || undefined} onValueChange={set("industry")}>
              <SelectTrigger id="industry" className="w-full">
                <SelectValue placeholder="Select an industry" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {COMPANY_INDUSTRIES.map((item) => (
                    <SelectItem key={item} value={item}>
                      {item}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="website">Website domain</FieldLabel>
            <Input
              id="website"
              value={values.websiteUrl}
              onChange={(event) => set("websiteUrl")(event.target.value)}
              placeholder="example.com"
            />
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor="description">About the company</FieldLabel>
          <RichTextEditor
            id="description"
            value={values.description}
            onChange={set("description")}
            minHeight="8rem"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="products">Products and services</FieldLabel>
          <Textarea
            id="products"
            value={values.productsServices}
            onChange={(event) => set("productsServices")(event.target.value)}
            rows={3}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="additional">Anything else (optional)</FieldLabel>
          <Textarea
            id="additional"
            value={values.additionalInfo}
            onChange={(event) => set("additionalInfo")(event.target.value)}
            rows={3}
          />
        </Field>
      </FieldGroup>

      <FieldGroup className="border-t border-border-default pt-8">
        <h3 className="text-sm font-semibold text-text-primary">Contact and location</h3>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input
              id="email"
              type="email"
              value={values.email}
              onChange={(event) => set("email")(event.target.value)}
              placeholder="hello@example.com"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="phone">Phone</FieldLabel>
            <Input
              id="phone"
              type="tel"
              value={values.phone}
              onChange={(event) => set("phone")(event.target.value)}
            />
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor="address">Address</FieldLabel>
          <Textarea
            id="address"
            value={values.address}
            onChange={(event) => set("address")(event.target.value)}
            rows={2}
            placeholder="Street, city, country"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="location">Location on job pages</FieldLabel>
          <RichTextEditor
            id="location"
            singleLine
            value={values.location}
            onChange={set("location")}
          />
          <FieldDescription>A short version, like “Bangalore” or “Remote”.</FieldDescription>
        </Field>
      </FieldGroup>

      <FieldGroup className="gap-3 border-t border-border-default pt-8">
        <h3 className="text-sm font-semibold text-text-primary">Social links</h3>
        {socialLinks.map((link, index) => (
          <div key={index} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] gap-2">
            <Input
              aria-label="Platform"
              value={link.platform}
              onChange={(event) => changeLink(index, { platform: event.target.value })}
              placeholder="LinkedIn"
            />
            <Input
              aria-label="Link"
              value={link.url}
              onChange={(event) => changeLink(index, { url: event.target.value })}
              placeholder="https://"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-9"
              aria-label={`Remove ${link.platform || "this link"}`}
              onClick={() =>
                setSocialLinks((links) =>
                  links.length === 1
                    ? [emptySocialLink()]
                    : links.filter((_, at) => at !== index),
                )
              }
            >
              <X aria-hidden />
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => setSocialLinks((links) => [...links, emptySocialLink()])}
        >
          <Plus data-icon="inline-start" aria-hidden />
          Add link
        </Button>
      </FieldGroup>

      <div className="sticky bottom-0 -mx-1 border-t border-border-default bg-surface-base px-1 py-3">
        <Button type="submit" disabled={updateOrg.isPending}>
          {updateOrg.isPending ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
