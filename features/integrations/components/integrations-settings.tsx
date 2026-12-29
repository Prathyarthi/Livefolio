"use client";

import { useState } from "react";
import { MoreHorizontal, Plus } from "lucide-react";
import { toast } from "sonner";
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
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  useIntegrationAction,
  useIntegrations,
  type Integration,
} from "@/features/integrations/api/use-integrations";
import { IntegrationDialog } from "@/features/integrations/components/integration-dialog";
import type { IntegrationKind } from "@/features/integrations/lib/integrations";
import { useOrganization } from "@/features/organization/api/use-organization";
import { SettingsHeader } from "@/features/organization/components/settings-shell";
import { ListSkeleton, QueryError } from "@/features/organization/components/workspace-ui";

const SECTIONS: Array<{ kind: IntegrationKind; title: string; description: string; add: string }> =
  [
    {
      kind: "slack",
      title: "Slack",
      description: "Post in a channel, for example when someone applies.",
      add: "Connect channel",
    },
    {
      kind: "webhook",
      title: "Webhooks",
      description: "Send jobs and applicants to Zapier, Make, or your own system.",
      add: "Add webhook",
    },
  ];

export function IntegrationsSettings({ orgSlug }: { orgSlug: string }) {
  const { data: org } = useOrganization(orgSlug);
  const { data, isLoading, error, refetch } = useIntegrations(orgSlug);
  const action = useIntegrationAction(orgSlug);
  const [editing, setEditing] = useState<{
    kind: IntegrationKind;
    integration: Integration | null;
  } | null>(null);
  const [removing, setRemoving] = useState<Integration | null>(null);

  async function test({ id, name }: Integration) {
    const progress = toast.loading(`Sending a test to ${name}…`);
    try {
      await action.mutateAsync({ type: "test", id });
      toast.success(`Test sent to ${name}`, { id: progress });
    } catch (problem) {
      toast.error(problem instanceof Error ? problem.message : "Couldn't send the test", {
        id: progress,
      });
    }
  }

  async function remove({ id, name }: Integration) {
    try {
      await action.mutateAsync({ type: "remove", id });
      toast.success(`${name} removed`);
    } catch (problem) {
      toast.error(problem instanceof Error ? problem.message : "Couldn't remove it");
    }
  }

  return (
    <section className="flex flex-col gap-8">
      <SettingsHeader
        title="Integrations"
        description="Places your workflows can send to. Connect one here, then add it as a step in a workflow."
      />
      {isLoading ? (
        <ListSkeleton rows={3} />
      ) : !data ? (
        <QueryError error={error} onRetry={() => void refetch()} />
      ) : (
        SECTIONS.map((section) => {
          const items = data.integrations.filter((item) => item.kind === section.kind);
          return (
            <section key={section.kind} aria-label={section.title} className="flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-default pb-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <h3 className="text-sm font-semibold text-text-primary">{section.title}</h3>
                  <p className="text-[13px] text-text-secondary">{section.description}</p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setEditing({ kind: section.kind, integration: null })}
                >
                  <Plus data-icon="inline-start" aria-hidden />
                  {section.add}
                </Button>
              </div>
              {items.length === 0 ? (
                <p className="py-3 text-sm text-text-muted">Nothing connected yet.</p>
              ) : (
                <ul className="divide-y divide-border-default border-b border-border-default">
                  {items.map((item) => (
                    <li key={item.id} className="flex min-h-12 items-center gap-3 py-1.5">
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-text-primary">
                        {item.name}
                      </span>
                      <span className="hidden max-w-48 truncate text-[13px] text-text-secondary sm:block">
                        {item.workspace ? `Only ${item.workspace.name}` : "Every workspace"}
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={action.isPending}
                        onClick={() => void test(item)}
                      >
                        Send test
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={`Change ${item.name}`}>
                            <MoreHorizontal aria-hidden />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onSelect={() => setEditing({ kind: item.kind, integration: item })}
                          >
                            Edit
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() => setRemoving(item)}
                          >
                            Remove
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })
      )}

      {editing ? (
        <IntegrationDialog
          orgSlug={orgSlug}
          kind={editing.kind}
          integration={editing.integration}
          workspaces={org?.workspaces ?? []}
          onClose={() => setEditing(null)}
        />
      ) : null}

      <AlertDialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Livefolio forgets its address. To use it again, you have to connect it again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => removing && void remove(removing)}>
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
