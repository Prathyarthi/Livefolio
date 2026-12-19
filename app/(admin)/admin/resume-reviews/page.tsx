"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

type ReviewRow = {
  id: string;
  slug: string | null;
  title: string;
  resumeHiddenTextFound: boolean;
  resumeHiddenTextChars: number;
  resumeInjectionFlagged: boolean;
  resumeReviewReason: string | null;
  updatedAt: string;
  user: { name: string; email: string };
};

export default function AdminResumeReviewsPage() {
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/resume-reviews", { cache: "no-store" });
      const json = (await res.json()) as { reviews?: ReviewRow[]; error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to load reviews");
      setRows(json.reviews ?? []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load reviews");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const markReviewed = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/resume-reviews/${id}`, { method: "POST" });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to update review");
      toast.success("Resume marked as reviewed");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update review");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow uppercase">Trust</p>
        <h1 className="mt-2 text-h1 text-text-primary">Resume reviews</h1>
        <p className="mt-1 text-body-sm text-text-secondary">
          Flagged imports stay out of recruiter search until they are reviewed.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Pending</CardTitle>
          <CardDescription>
            {loading ? "Loading…" : `${rows.length} waiting`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {!loading && rows.length === 0 ? (
            <p className="text-sm text-text-secondary">No resumes are waiting for review.</p>
          ) : null}
          {rows.map((row) => (
            <div
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-border-default p-4"
            >
              <div className="min-w-0 space-y-1">
                <p className="font-medium text-text-primary">
                  {row.user.name} · {row.user.email}
                </p>
                <p className="text-sm text-text-secondary">
                  {row.title || "Untitled portfolio"}
                  {row.slug ? ` · /${row.slug}` : ""}
                </p>
                <div className="flex flex-wrap gap-2">
                  {row.resumeInjectionFlagged ? <Badge>Injection language</Badge> : null}
                  {row.resumeHiddenTextFound ? (
                    <Badge>Hidden text ({row.resumeHiddenTextChars})</Badge>
                  ) : null}
                </div>
              </div>
              <Button
                onClick={() => void markReviewed(row.id)}
                disabled={busyId === row.id}
              >
                Mark reviewed
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
