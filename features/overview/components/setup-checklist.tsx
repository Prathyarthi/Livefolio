"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { OverviewSetup } from "@/features/overview/api/use-overview";
import { CreateWorkspaceDialog } from "@/features/organization/components/create-workspace-dialog";
import { newJobPath, orgPath } from "@/features/organization/lib/paths";
import { cn } from "@/lib/utils";

const CHANGED = "livefolio:setup-dismissed";

function useDismissed(orgSlug: string) {
  const key = `${CHANGED}:${orgSlug}`;
  const dismissed = useSyncExternalStore(
    (onChange) => {
      window.addEventListener(CHANGED, onChange);
      return () => window.removeEventListener(CHANGED, onChange);
    },
    () => {
      try {
        return localStorage.getItem(key) === "1";
      } catch {
        return false;
      }
    },
    () => true,
  );
  function dismiss() {
    try {
      localStorage.setItem(key, "1");
    } catch {
      // Private browsing: it stays until the steps are done.
    }
    window.dispatchEvent(new Event(CHANGED));
  }
  return { dismissed, dismiss };
}

/** First-run steps. Goes away once they are done, or when someone hides it. */
export function SetupChecklist({
  orgSlug,
  setup,
}: {
  orgSlug: string;
  setup: OverviewSetup;
}) {
  const { dismissed, dismiss } = useDismissed(orgSlug);
  const [creating, setCreating] = useState(false);

  const steps = [
    {
      done: setup.workspace,
      title: "Create a workspace",
      detail: "Keeps one team's jobs together, like Engineering or Sales.",
      action: "Create workspace",
      onClick: () => setCreating(true),
    },
    {
      done: setup.profile,
      title: "Add company details",
      detail: "Needed before a job can go live.",
      action: "Add details",
      href: orgPath(orgSlug, "settings"),
    },
    {
      done: setup.team,
      title: "Invite your team",
      detail: "Recruiters and hiring managers you'll assign to jobs.",
      action: "Invite people",
      href: `${orgPath(orgSlug, "settings")}#team`,
    },
    {
      done: setup.job,
      title: "Create your first job",
      detail: "It starts as a draft that only your team can see.",
      action: "Create job",
      href: setup.workspace ? newJobPath(orgSlug) : null,
    },
  ];
  const left = steps.filter((step) => !step.done).length;
  // Without a workspace there is nothing else to show, so it cannot be hidden.
  if (left === 0 || (dismissed && setup.workspace)) return null;
  const next = steps.findIndex((step) => !step.done);

  return (
    <section
      aria-labelledby="setup-title"
      className="rounded-[var(--radius-lg)] border border-border-default bg-surface-raised"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <h2 id="setup-title" className="text-sm font-semibold text-text-primary">
          Finish setting up{" "}
          <span className="font-normal text-text-secondary">
            ({steps.length - left} of {steps.length} done)
          </span>
        </h2>
        {setup.workspace ? (
          <Button variant="ghost" size="xs" onClick={dismiss}>
            Hide
          </Button>
        ) : null}
      </div>
      <ol className="divide-y divide-border-default border-t border-border-default">
        {steps.map((step, index) => (
          <li key={step.title} className="flex items-center gap-3 px-4 py-2.5">
            <span
              className={cn(
                "flex size-5 shrink-0 items-center justify-center rounded-full border",
                step.done
                  ? "border-success bg-success-bg text-success"
                  : "border-border-strong",
              )}
            >
              {step.done ? <Check className="size-3" aria-hidden /> : null}
              <span className="sr-only">{step.done ? "Done:" : "To do:"}</span>
            </span>
            <div className="min-w-0 flex-1">
              <p
                className={cn(
                  "text-sm font-medium",
                  step.done ? "text-text-muted" : "text-text-primary",
                )}
              >
                {step.title}
              </p>
              {step.done ? null : (
                <p className="text-xs text-text-secondary">{step.detail}</p>
              )}
            </div>
            {step.done || step.href === null ? null : step.href ? (
              <Button size="xs" variant={index === next ? "default" : "ghost"} asChild>
                <Link href={step.href}>{step.action}</Link>
              </Button>
            ) : (
              <Button
                size="xs"
                variant={index === next ? "default" : "ghost"}
                onClick={step.onClick}
              >
                {step.action}
              </Button>
            )}
          </li>
        ))}
      </ol>
      <CreateWorkspaceDialog
        orgSlug={orgSlug}
        open={creating}
        onOpenChange={setCreating}
      />
    </section>
  );
}
