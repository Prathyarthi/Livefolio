"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";

type GrantRow = {
  id: string;
  email: string;
  status: "pending" | "applied";
  durationMonths: number | null;
  endsAt: string | null;
  grantedBy: string;
  grantedAt: string;
  appliedAt: string | null;
  resultingUntil: string | null;
  note: string | null;
};

type ResultRow = {
  email: string;
  outcome: string;
  complimentaryProUntil: string | null;
  grantId: string | null;
  message: string;
};

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export default function AdminGrantsPage() {
  const [emailText, setEmailText] = useState("");
  const [durationMonths, setDurationMonths] = useState("3");
  const [endsAt, setEndsAt] = useState("");
  const [useEndDate, setUseEndDate] = useState(false);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [results, setResults] = useState<ResultRow[]>([]);
  const [grants, setGrants] = useState<GrantRow[]>([]);
  const [loading, setLoading] = useState(true);

  const loadGrants = useCallback(async () => {
    const res = await fetch("/api/admin/grants?limit=100", { cache: "no-store" });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error ?? "Failed to load grants");
    }
    const data = (await res.json()) as { grants: GrantRow[] };
    setGrants(data.grants);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await loadGrants();
      } catch (error) {
        if (!cancelled) {
          toast.error(
            error instanceof Error ? error.message : "Failed to load grants",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadGrants]);

  async function onCsvUpload(file: File | null) {
    if (!file) return;
    const text = await file.text();
    setEmailText((prev) => (prev.trim() ? `${prev.trim()}\n${text}` : text));
    toast.success("Emails loaded from CSV");
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setResults([]);
    try {
      const body: Record<string, unknown> = {
        emailText,
        note: note.trim() || null,
      };
      if (useEndDate) {
        if (!endsAt) throw new Error("Pick an end date");
        body.endsAt = new Date(endsAt).toISOString();
      } else {
        const months = Number(durationMonths);
        if (!Number.isFinite(months) || months <= 0) {
          throw new Error("Duration must be a positive number of months");
        }
        body.durationMonths = months;
      }

      const res = await fetch("/api/admin/grants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        results?: ResultRow[];
        invalid?: string[];
      };
      if (!res.ok) throw new Error(data.error ?? "Grant failed");

      setResults(data.results ?? []);
      if (data.invalid?.length) {
        toast.message(`${data.invalid.length} invalid email(s) skipped`);
      }
      toast.success("Grants processed");
      await loadGrants();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Grant failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function downloadCsv() {
    try {
      const res = await fetch("/api/admin/grants?format=csv&limit=500", {
        cache: "no-store",
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Export failed");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "manual-grants.csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success("CSV downloaded");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Export failed");
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-h2 text-text-primary">Complimentary Pro grants</h1>
        <p className="mt-1 text-body-sm text-text-secondary">
          Grant time-limited Pro by email. Existing later end dates are kept.
          Unknown emails stay pending until signup.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Grant Pro</CardTitle>
          <CardDescription>
            Paste emails, upload a CSV, choose months or an end date.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-5">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="grant-emails">Emails</Label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-text-secondary hover:text-text-primary">
                  <Upload className="h-3.5 w-3.5" />
                  Upload CSV
                  <input
                    type="file"
                    accept=".csv,text/csv,text/plain"
                    className="sr-only"
                    onChange={(event) =>
                      void onCsvUpload(event.target.files?.[0] ?? null)
                    }
                  />
                </label>
              </div>
              <Textarea
                id="grant-emails"
                value={emailText}
                onChange={(event) => setEmailText(event.target.value)}
                placeholder={"one@example.com\ntwo@example.com"}
                rows={6}
                required
              />
            </div>

            <div className="flex flex-wrap gap-4">
              <Label className="inline-flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  checked={!useEndDate}
                  onChange={() => setUseEndDate(false)}
                />
                Duration (months)
              </Label>
              <Label className="inline-flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  checked={useEndDate}
                  onChange={() => setUseEndDate(true)}
                />
                Explicit end date
              </Label>
            </div>

            {!useEndDate ? (
              <div className="max-w-xs space-y-2">
                <Label htmlFor="duration-months">Months</Label>
                <Input
                  id="duration-months"
                  type="number"
                  min={1}
                  max={120}
                  value={durationMonths}
                  onChange={(event) => setDurationMonths(event.target.value)}
                  required={!useEndDate}
                />
              </div>
            ) : (
              <div className="max-w-xs space-y-2">
                <Label htmlFor="ends-at">End date</Label>
                <Input
                  id="ends-at"
                  type="datetime-local"
                  value={endsAt}
                  onChange={(event) => setEndsAt(event.target.value)}
                  required={useEndDate}
                />
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="grant-note">Note (optional)</Label>
              <Input
                id="grant-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Campus ambassadors Q2"
              />
            </div>

            <Button type="submit" disabled={submitting || !emailText.trim()}>
              {submitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Granting…
                </>
              ) : (
                "Grant Pro"
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      {results.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Last batch results</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="text-text-secondary">
                <tr className="border-b border-border-default">
                  <th className="py-2 pr-3 font-medium">Email</th>
                  <th className="py-2 pr-3 font-medium">Outcome</th>
                  <th className="py-2 pr-3 font-medium">Pro until</th>
                  <th className="py-2 font-medium">Message</th>
                </tr>
              </thead>
              <tbody>
                {results.map((row) => (
                  <tr
                    key={`${row.email}-${row.grantId ?? row.outcome}`}
                    className="border-b border-border-default/60"
                  >
                    <td className="py-2 pr-3 font-mono text-xs">{row.email}</td>
                    <td className="py-2 pr-3">
                      <Badge variant="secondary">{row.outcome}</Badge>
                    </td>
                    <td className="py-2 pr-3 text-text-secondary">
                      {formatDate(row.complimentaryProUntil)}
                    </td>
                    <td className="py-2 text-text-secondary">{row.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-base">Past grants</CardTitle>
            <CardDescription>Most recent 100 grants.</CardDescription>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={downloadCsv}>
            <Download className="mr-1.5 h-3.5 w-3.5" />
            Export CSV
          </Button>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {loading ? (
            <p className="text-sm text-text-secondary">Loading…</p>
          ) : grants.length === 0 ? (
            <p className="text-sm text-text-secondary">No grants yet.</p>
          ) : (
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-text-secondary">
                <tr className="border-b border-border-default">
                  <th className="py-2 pr-3 font-medium">Email</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 font-medium">Duration / end</th>
                  <th className="py-2 pr-3 font-medium">Result</th>
                  <th className="py-2 pr-3 font-medium">Granted</th>
                  <th className="py-2 font-medium">By</th>
                </tr>
              </thead>
              <tbody>
                {grants.map((grant) => (
                  <tr
                    key={grant.id}
                    className="border-b border-border-default/60"
                  >
                    <td className="py-2 pr-3 font-mono text-xs">{grant.email}</td>
                    <td className="py-2 pr-3">
                      <Badge
                        variant={
                          grant.status === "pending" ? "outline" : "secondary"
                        }
                      >
                        {grant.status}
                      </Badge>
                    </td>
                    <td className="py-2 pr-3 text-text-secondary">
                      {grant.durationMonths != null
                        ? `${grant.durationMonths} mo`
                        : formatDate(grant.endsAt)}
                    </td>
                    <td className="py-2 pr-3 text-text-secondary">
                      {formatDate(grant.resultingUntil)}
                    </td>
                    <td className="py-2 pr-3 text-text-secondary">
                      {formatDate(grant.grantedAt)}
                    </td>
                    <td className="py-2 text-text-secondary">{grant.grantedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}