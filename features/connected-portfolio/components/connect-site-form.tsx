"use client";

import { useId, useState, type FormEvent } from "react";
import { Globe, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useConnectPortfolio } from "@/features/connected-portfolio/api/use-connected-portfolio";

export function ConnectSiteForm({
  initialUrl = "",
  submitLabel = "Connect",
  successMessage = "Portfolio site connected",
  autoFocus = false,
  className,
  onDone,
}: {
  initialUrl?: string;
  submitLabel?: string;
  successMessage?: string;
  autoFocus?: boolean;
  className?: string;
  onDone?: () => void;
}) {
  const inputId = useId();
  const errorId = `${inputId}-error`;
  const connect = useConnectPortfolio();
  const [url, setUrl] = useState(initialUrl);
  const [error, setError] = useState<string | null>(null);
  const unchanged = initialUrl !== "" && url.trim() === initialUrl;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!url.trim()) {
      setError("Paste the link to your portfolio site.");
      return;
    }
    setError(null);
    connect.mutate(
      { url: url.trim() },
      {
        onSuccess: (result) => {
          if (result.fetch.ok) {
            toast.success(successMessage);
          } else {
            toast.warning("Connected, but we could not read the site yet", {
              description: result.fetch.error ?? "You can retry from the site card.",
            });
          }
          onDone?.();
        },
        onError: (e) => setError(e.message),
      },
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className={cn("flex flex-col gap-2", className)}>
      <Label htmlFor={inputId}>Portfolio link</Label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <Globe
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-text-muted"
            aria-hidden
          />
          <Input
            id={inputId}
            type="text"
            inputMode="url"
            spellCheck={false}
            autoCapitalize="none"
            autoComplete="url"
            autoFocus={autoFocus}
            placeholder="yourname.com"
            value={url}
            maxLength={2048}
            onChange={(e) => {
              setUrl(e.target.value);
              if (error) setError(null);
            }}
            disabled={connect.isPending}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            className="pl-10"
          />
        </div>
        <Button type="submit" disabled={connect.isPending || unchanged} className="sm:min-w-36">
          {connect.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {connect.isPending ? "Connecting…" : submitLabel}
        </Button>
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-body-sm text-danger">
          {error}
        </p>
      ) : (
        <p className="text-xs text-text-muted">
          We read your title and preview image. Nothing on your site changes.
        </p>
      )}
    </form>
  );
}