"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type RedeemFormProps = {
  signedIn: boolean;
  email: string | null;
};

type RedeemSuccess = {
  complimentaryProUntil: string;
  keptExisting: boolean;
  durationMonths: number;
};

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  } catch {
    return iso;
  }
}

export function RedeemForm({ signedIn, email }: RedeemFormProps) {
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<RedeemSuccess | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (!signedIn) {
      setError("Sign in with Google or GitHub to redeem a code.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        complimentaryProUntil?: string;
        keptExisting?: boolean;
        durationMonths?: number;
      };

      if (!res.ok) {
        const message = data.error ?? "Unable to redeem code.";
        setError(message);
        toast.error(message);
        return;
      }

      if (!data.complimentaryProUntil) {
        setError("Redeem succeeded but no end date was returned.");
        return;
      }

      setSuccess({
        complimentaryProUntil: data.complimentaryProUntil,
        keptExisting: Boolean(data.keptExisting),
        durationMonths: data.durationMonths ?? 0,
      });
      toast.success("Pro access updated");
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader className="text-center">
        <CardTitle className="text-2xl font-bold">Redeem Pro code</CardTitle>
        <CardDescription>
          Enter a complimentary Livefolio Pro code. Existing later end dates are
          never shortened.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!signedIn ? (
          <div className="rounded-[var(--radius-lg)] border border-border-default bg-surface-sunken/50 px-4 py-3 text-sm text-text-secondary">
            You need to{" "}
            <Link
              href={`/sign-in?callbackUrl=${encodeURIComponent("/redeem")}`}
              className="font-medium text-brand-primary hover:underline"
            >
              sign in with Google or GitHub
            </Link>{" "}
            before redeeming.
          </div>
        ) : (
          <p className="text-center text-sm text-text-secondary">
            Signed in as {email}
          </p>
        )}

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="redeem-code">Code</Label>
            <Input
              id="redeem-code"
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="PRO-XXXX"
              autoComplete="off"
              spellCheck={false}
              disabled={!signedIn || submitting}
              className="font-mono tracking-wide"
            />
          </div>

          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}

          {success ? (
            <div className="rounded-[var(--radius-lg)] border border-success/30 bg-success-bg/60 px-4 py-3 text-sm text-text-primary">
              <p>
                Pro included free until{" "}
                <span className="font-medium">
                  {formatDate(success.complimentaryProUntil)}
                </span>
                .
              </p>
              {success.keptExisting ? (
                <p className="mt-1 text-text-secondary">
                  Your existing later Pro end date was kept.
                </p>
              ) : null}
              <p className="mt-2">
                <Link
                  href="/dashboard/billing"
                  className="font-medium text-brand-primary hover:underline"
                >
                  View billing
                </Link>
              </p>
            </div>
          ) : null}

          <Button
            type="submit"
            className="w-full"
            disabled={!signedIn || submitting || !code.trim()}
          >
            {submitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Redeeming…
              </>
            ) : (
              "Redeem"
            )}
          </Button>
        </form>
      </CardContent>
      <CardFooter className="justify-center text-sm text-text-muted">
        <Link href="/dashboard" className="hover:text-text-primary">
          Back to dashboard
        </Link>
      </CardFooter>
    </Card>
  );
}