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

type RedeemCodeRow = {
  id: string;
  code: string;
  label: string | null;
  durationMonths: number;
  maxRedemptions: number | null;
  expiresAt: string | null;
  active: boolean;
  createdAt: string;
  redemptionCount: number;
  allowedEmailCount: number;
};

type CodeDetail = RedeemCodeRow & {
  allowedEmails: string[];
  redemptions: Array<{
    id: string;
    userId: string;
    email: string;
    name: string;
    redeemedAt: string;
  }>;
};

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export default function AdminRedeemCodesPage() {
  const [codes, setCodes] = useState<RedeemCodeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CodeDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [code, setCode] = useState("");
  const [label, setLabel] = useState("");
  const [durationMonths, setDurationMonths] = useState("3");
  const [maxRedemptions, setMaxRedemptions] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [allowedEmailText, setAllowedEmailText] = useState("");

  const loadCodes = useCallback(async () => {
    const res = await fetch("/api/admin/redeem-codes", { cache: "no-store" });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error ?? "Failed to load codes");
    }
    const data = (await res.json()) as { codes: RedeemCodeRow[] };
    setCodes(data.codes);
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/admin/redeem-codes/${id}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Failed to load code");
      }
      const data = (await res.json()) as { code: CodeDetail };
      setDetail(data.code);
      setSelectedId(id);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await loadCodes();
      } catch (error) {
        if (!cancelled) {
          toast.error(
            error instanceof Error ? error.message : "Failed to load codes",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadCodes]);

  async function onCsvUpload(file: File | null) {
    if (!file) return;
    const text = await file.text();
    setAllowedEmailText((prev) =>
      prev.trim() ? `${prev.trim()}\n${text}` : text,
    );
    toast.success("Allowed emails loaded from CSV");
  }

  async function onCreate(event: React.FormEvent) {
    event.preventDefault();
    setCreating(true);
    try {
      const months = Number(durationMonths);
      if (!Number.isFinite(months) || months <= 0) {
        throw new Error("Duration must be a positive number of months");
      }

      const body: Record<string, unknown> = {
        code,
        label: label.trim() || null,
        durationMonths: months,
        maxRedemptions: maxRedemptions.trim()
          ? Number(maxRedemptions)
          : null,
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
        allowedEmailText: allowedEmailText.trim() || undefined,
      };

      const res = await fetch("/api/admin/redeem-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: RedeemCodeRow;
        invalid?: string[];
      };
      if (!res.ok) throw new Error(data.error ?? "Create failed");

      toast.success(`Created ${data.code?.code ?? "code"}`);
      if (data.invalid?.length) {
        toast.message(`${data.invalid.length} invalid email(s) skipped`);
      }
      setCode("");
      setLabel("");
      setMaxRedemptions("");
      setExpiresAt("");
      setAllowedEmailText("");
      await loadCodes();
      if (data.code?.id) await loadDetail(data.code.id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Create failed");
    } finally {
      setCreating(false);
    }
  }

  async function deactivate(id: string) {
    try {
      const res = await fetch(`/api/admin/redeem-codes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: false }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Deactivate failed");
      }
      toast.success("Code deactivated");
      await loadCodes();
      if (selectedId === id) await loadDetail(id);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Deactivate failed",
      );
    }
  }

  async function exportRedemptions(id: string, codeValue: string) {
    try {
      const res = await fetch(
        `/api/admin/redeem-codes/${id}?format=csv`,
        { cache: "no-store" },
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Export failed");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `redeem-${codeValue}-redemptions.csv`;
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
        <h1 className="text-h2 text-text-primary">Redeem codes</h1>
        <p className="mt-1 text-body-sm text-text-secondary">
          Create Pro redeem codes, optionally restrict them to an email list,
          and review redemptions.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Create code</CardTitle>
          <CardDescription>
            Codes are stored uppercase. Leave allowed emails empty for an open
            code.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onCreate} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="code-value">Code</Label>
                <Input
                  id="code-value"
                  value={code}
                  onChange={(event) => setCode(event.target.value.toUpperCase())}
                  placeholder="CAMPUS-2026"
                  className="font-mono"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="code-label">Label (optional)</Label>
                <Input
                  id="code-label"
                  value={label}
                  onChange={(event) => setLabel(event.target.value)}
                  placeholder="Campus ambassadors"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="code-months">Duration (months)</Label>
                <Input
                  id="code-months"
                  type="number"
                  min={1}
                  max={120}
                  value={durationMonths}
                  onChange={(event) => setDurationMonths(event.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="code-max">Max redemptions (optional)</Label>
                <Input
                  id="code-max"
                  type="number"
                  min={1}
                  value={maxRedemptions}
                  onChange={(event) => setMaxRedemptions(event.target.value)}
                  placeholder="Unlimited"
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="code-expires">Code expiry (optional)</Label>
                <Input
                  id="code-expires"
                  type="datetime-local"
                  value={expiresAt}
                  onChange={(event) => setExpiresAt(event.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="allowed-emails">Allowed emails (optional)</Label>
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
                id="allowed-emails"
                value={allowedEmailText}
                onChange={(event) => setAllowedEmailText(event.target.value)}
                placeholder="Leave empty for any signed-in user"
                rows={4}
              />
            </div>

            <Button type="submit" disabled={creating || !code.trim()}>
              {creating ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Creating…
                </>
              ) : (
                "Create code"
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Codes</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {loading ? (
            <p className="text-sm text-text-secondary">Loading…</p>
          ) : codes.length === 0 ? (
            <p className="text-sm text-text-secondary">No codes yet.</p>
          ) : (
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="text-text-secondary">
                <tr className="border-b border-border-default">
                  <th className="py-2 pr-3 font-medium">Code</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 font-medium">Duration</th>
                  <th className="py-2 pr-3 font-medium">Redemptions</th>
                  <th className="py-2 pr-3 font-medium">Allowed</th>
                  <th className="py-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {codes.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-border-default/60"
                  >
                    <td className="py-2 pr-3">
                      <button
                        type="button"
                        className="font-mono text-xs text-brand-primary hover:underline"
                        onClick={() => void loadDetail(row.id)}
                      >
                        {row.code}
                      </button>
                      {row.label ? (
                        <div className="text-xs text-text-muted">{row.label}</div>
                      ) : null}
                    </td>
                    <td className="py-2 pr-3">
                      <Badge variant={row.active ? "secondary" : "outline"}>
                        {row.active ? "active" : "inactive"}
                      </Badge>
                    </td>
                    <td className="py-2 pr-3 text-text-secondary">
                      {row.durationMonths} mo
                      {row.expiresAt ? (
                        <div className="text-xs">
                          expires {formatDate(row.expiresAt)}
                        </div>
                      ) : null}
                    </td>
                    <td className="py-2 pr-3 text-text-secondary">
                      {row.redemptionCount}
                      {row.maxRedemptions != null
                        ? ` / ${row.maxRedemptions}`
                        : ""}
                    </td>
                    <td className="py-2 pr-3 text-text-secondary">
                      {row.allowedEmailCount === 0
                        ? "Open"
                        : row.allowedEmailCount}
                    </td>
                    <td className="py-2">
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void loadDetail(row.id)}
                        >
                          View
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void exportRedemptions(row.id, row.code)
                          }
                        >
                          <Download className="mr-1 h-3.5 w-3.5" />
                          CSV
                        </Button>
                        {row.active ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => void deactivate(row.id)}
                          >
                            Deactivate
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {selectedId ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {detail?.code ?? "Code detail"}
            </CardTitle>
            <CardDescription>
              Redemptions and allowed emails for this code.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {detailLoading || !detail ? (
              <p className="text-sm text-text-secondary">Loading…</p>
            ) : (
              <>
                <div className="flex flex-wrap gap-3 text-sm text-text-secondary">
                  <span>{detail.durationMonths} months</span>
                  <span>
                    {detail.redemptionCount} redemption
                    {detail.redemptionCount === 1 ? "" : "s"}
                  </span>
                  <span>
                    {detail.allowedEmailCount === 0
                      ? "Open to any signed-in user"
                      : `${detail.allowedEmailCount} allowed email(s)`}
                  </span>
                </div>

                {detail.allowedEmails.length > 0 ? (
                  <div>
                    <p className="mb-2 text-sm font-medium text-text-primary">
                      Allowed emails
                    </p>
                    <div className="max-h-40 overflow-auto rounded-[var(--radius-lg)] border border-border-default bg-surface-sunken/40 p-3 font-mono text-xs">
                      {detail.allowedEmails.join("\n")}
                    </div>
                  </div>
                ) : null}

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead className="text-text-secondary">
                      <tr className="border-b border-border-default">
                        <th className="py-2 pr-3 font-medium">Email</th>
                        <th className="py-2 pr-3 font-medium">Name</th>
                        <th className="py-2 font-medium">Redeemed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.redemptions.length === 0 ? (
                        <tr>
                          <td
                            colSpan={3}
                            className="py-3 text-text-secondary"
                          >
                            No redemptions yet.
                          </td>
                        </tr>
                      ) : (
                        detail.redemptions.map((row) => (
                          <tr
                            key={row.id}
                            className="border-b border-border-default/60"
                          >
                            <td className="py-2 pr-3 font-mono text-xs">
                              {row.email}
                            </td>
                            <td className="py-2 pr-3">{row.name}</td>
                            <td className="py-2 text-text-secondary">
                              {formatDate(row.redeemedAt)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
