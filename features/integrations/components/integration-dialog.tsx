"use client";

import { useState } from "react";
import { toast } from "sonner";
import { BrandButton, Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  useIntegrationAction,
  useSigningSecret,
  type Integration,
} from "@/features/integrations/api/use-integrations";
import type { IntegrationKind } from "@/features/integrations/lib/integrations";
import { Choice } from "@/features/workflows/components/step-fields";

const ALL = "all";

const TEXT: Record<
  IntegrationKind,
  { title: string; description: string; name: string; address: string; placeholder: string }
> = {
  slack: {
    title: "Connect a Slack channel",
    description:
      "In Slack, create an app, turn on Incoming Webhooks and add one for the channel. Paste its address here.",
    name: "#hiring",
    address: "Webhook address from Slack",
    placeholder: "https://hooks.slack.com/services/…",
  },
  webhook: {
    title: "Add a webhook",
    description:
      "Workflows send the job as JSON to this address. When someone applied, that includes the candidate's name and email.",
    name: "Zapier",
    address: "Address",
    placeholder: "https://example.com/hooks/livefolio",
  },
};

/** Connects something new, or edits `integration`. Mount it only while it's open. */
export function IntegrationDialog({
  orgSlug,
  kind,
  integration,
  workspaces,
  onClose,
}: {
  orgSlug: string;
  kind: IntegrationKind;
  integration: Integration | null;
  workspaces: Array<{ id: string; name: string }>;
  onClose: () => void;
}) {
  const action = useIntegrationAction(orgSlug);
  const [name, setName] = useState(integration?.name ?? "");
  const [address, setAddress] = useState("");
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const text = TEXT[kind];

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    try {
      await action.mutateAsync(
        integration
          ? { type: "update", id: integration.id, input: { name, address: address || undefined } }
          : { type: "add", input: { kind, name, address, workspaceId } },
      );
      toast.success(integration ? "Changes saved" : `${name.trim()} connected`);
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save this");
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !action.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="flex min-w-0 flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{integration ? `Edit ${integration.name}` : text.title}</DialogTitle>
            <DialogDescription>{text.description}</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="integration-name">Name</FieldLabel>
              <Input
                id="integration-name"
                value={name}
                required
                maxLength={60}
                placeholder={text.name}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="integration-address">
                {integration ? "New address" : text.address}
              </FieldLabel>
              <Input
                id="integration-address"
                type="url"
                autoComplete="off"
                value={address}
                required={!integration}
                maxLength={2000}
                placeholder={text.placeholder}
                onChange={(event) => setAddress(event.target.value)}
              />
              {integration ? (
                <FieldDescription>
                  Leave empty to keep the current one. We don&apos;t show it again.
                </FieldDescription>
              ) : null}
            </Field>
            {!integration && workspaces.length > 1 ? (
              <Field>
                <FieldLabel htmlFor="integration-workspace">Who can use it</FieldLabel>
                <Choice
                  id="integration-workspace"
                  className="w-full"
                  value={workspaceId ?? ALL}
                  options={[
                    { value: ALL, label: "Workflows in every workspace" },
                    ...workspaces.map((item) => ({ value: item.id, label: `Only ${item.name}` })),
                  ]}
                  onChange={(next) => setWorkspaceId(next === ALL ? null : next)}
                />
              </Field>
            ) : null}
            {integration?.kind === "webhook" ? (
              <SigningSecret orgSlug={orgSlug} id={integration.id} />
            ) : null}
          </FieldGroup>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={action.isPending}
              onClick={onClose}
            >
              Cancel
            </Button>
            <BrandButton type="submit" disabled={action.isPending}>
              {action.isPending ? "Saving…" : integration ? "Save changes" : "Connect"}
            </BrandButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SigningSecret({ orgSlug, id }: { orgSlug: string; id: string }) {
  const { data, error } = useSigningSecret(orgSlug, id);

  async function copy() {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.secret);
      toast.success("Signing secret copied");
    } catch {
      toast.error("Couldn't copy it. Select the text and copy it yourself.");
    }
  }

  return (
    <Field>
      <FieldLabel htmlFor="integration-secret">Signing secret</FieldLabel>
      <div className="flex gap-2">
        <Input
          id="integration-secret"
          readOnly
          value={data?.secret ?? ""}
          placeholder={error ? "Couldn't load it" : "Loading…"}
          className="font-mono text-[13px]"
        />
        <Button type="button" variant="outline" disabled={!data} onClick={() => void copy()}>
          Copy
        </Button>
      </div>
      <FieldDescription>
        Optional. Your developer can use it to check the X-Livefolio-Signature header, which has a
        time and the HMAC-SHA256 of &quot;time.body&quot;.
      </FieldDescription>
    </Field>
  );
}
