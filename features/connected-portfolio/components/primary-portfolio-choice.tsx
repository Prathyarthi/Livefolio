"use client";

import { Globe, LayoutTemplate, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";
import { useSetPrimaryPortfolio } from "@/features/connected-portfolio/api/use-connected-portfolio";
import type { OwnerConnectedPortfolio } from "@/features/connected-portfolio/lib/types";

type Choice = "livefolio" | "site";

function ChoiceOption({
  value,
  icon: Icon,
  title,
  description,
  outcome,
  selected,
  disabled,
}: {
  value: Choice;
  icon: LucideIcon;
  title: string;
  description: string;
  outcome: string;
  selected: boolean;
  disabled?: boolean;
}) {
  const id = `primary-${value}`;
  return (
    <Label
      htmlFor={id}
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-[var(--radius-md)] border border-border-default bg-surface-raised p-4 font-normal transition-colors hover:bg-surface-sunken",
        selected && "border-brand-primary bg-brand-light/40 hover:bg-brand-light/40",
        disabled && "cursor-not-allowed opacity-60 hover:bg-surface-raised",
      )}
    >
      <RadioGroupItem id={id} value={value} disabled={disabled} className="mt-0.5" />
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="flex flex-wrap items-center gap-2 text-body-sm font-medium text-text-primary">
          <Icon className="size-4 text-text-secondary" aria-hidden />
          {title}
          {selected ? <Badge variant="brand">Primary</Badge> : null}
        </span>
        <span className="text-body-sm text-text-secondary">{description}</span>
        <span className="text-xs text-text-muted">{outcome}</span>
      </span>
    </Label>
  );
}

export function PrimaryPortfolioChoice({ site }: { site: OwnerConnectedPortfolio }) {
  const setPrimary = useSetPrimaryPortfolio();
  const siteReadable = site.fetchStatus === "ok" || Boolean(site.title);
  const value: Choice = site.isPrimary ? "site" : "livefolio";

  function handleChange(next: string) {
    const isPrimary = next === "site";
    if (isPrimary === site.isPrimary) return;
    setPrimary.mutate(isPrimary, {
      onSuccess: () =>
        toast.success(
          isPrimary ? "Your portfolio site is now primary" : "Your Livefolio profile is now primary",
        ),
      onError: (e) => toast.error(e.message),
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Primary portfolio</CardTitle>
        <CardDescription>
          Choose what your Livefolio link and recruiters open first. Your profile details still
          power search and matching either way, and you can switch at any time.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <RadioGroup
          value={value}
          onValueChange={handleChange}
          disabled={setPrimary.isPending}
          aria-label="Primary portfolio"
          className="grid gap-3 md:grid-cols-2"
        >
          <ChoiceOption
            value="livefolio"
            icon={LayoutTemplate}
            title="Livefolio profile"
            description="Your Livefolio template is your public page. Your site shows as a link at the top."
            outcome="Recruiters open your Livefolio."
            selected={value === "livefolio"}
          />
          <ChoiceOption
            value="site"
            icon={Globe}
            title="My portfolio site"
            description={`Your Livefolio link opens a focused page built around ${site.hostname}, with your key details alongside.`}
            outcome={
              siteReadable
                ? "Recruiters go straight to your site, and it is attached to every application."
                : "Available once we have read your site. Refresh it to try again."
            }
            selected={value === "site"}
            disabled={!siteReadable && !site.isPrimary}
          />
        </RadioGroup>
      </CardContent>
    </Card>
  );
}
