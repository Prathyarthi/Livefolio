"use client";

import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { JobStatusBadge } from "@/features/organization/components/workspace-ui";
import { jobPath } from "@/features/organization/lib/paths";
import type { DraftJob } from "@/features/agent-hiring/lib/brief";
import type { AgentJobRef } from "@/features/agent-hiring/lib/session";
import {
  EMPLOYMENT_TYPE_LABELS,
  JOB_STATUS_LABELS,
} from "@/features/jobs/constants/labels";

export function AgentDraftPanel({
  draft,
  job,
  orgSlug,
  busy,
  onPatch,
  onApprove,
  onPublish,
  onRerun,
  publishing,
}: {
  draft: DraftJob;
  job: AgentJobRef | null;
  orgSlug: string;
  busy: boolean;
  onPatch: (patch: Partial<DraftJob>) => void;
  onApprove: (publish: boolean) => void;
  onPublish: () => void;
  onRerun: () => void;
  publishing: boolean;
}) {
  const locked = Boolean(job);

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
      <div className="space-y-1">
        <p className="font-medium text-text-primary">Review the draft job</p>
        <p className="text-body-sm text-text-secondary">
          Edit anything that is off. Nothing is published until you approve it.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5 md:col-span-2">
          <Label htmlFor="title">Title</Label>
          <Input
            id="title"
            value={draft.title}
            disabled={locked}
            onChange={(e) => onPatch({ title: e.target.value })}
          />
        </div>
        <div className="space-y-1.5 md:col-span-2">
          <Label htmlFor="summary">What the role is</Label>
          <Textarea
            id="summary"
            rows={5}
            value={draft.summary}
            disabled={locked}
            onChange={(e) => onPatch({ summary: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Employment</Label>
          <Select
            value={draft.employmentType ?? "unset"}
            disabled={locked}
            onValueChange={(v) =>
              onPatch({
                employmentType: v === "unset" ? null : (v as DraftJob["employmentType"]),
              })
            }
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="unset">Not set</SelectItem>
              {Object.entries(EMPLOYMENT_TYPE_LABELS).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Workplace</Label>
          <Select
            value={draft.workplaceType ?? "unset"}
            disabled={locked}
            onValueChange={(v) =>
              onPatch({ workplaceType: v === "unset" ? null : (v as DraftJob["workplaceType"]) })
            }
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="unset">Not set</SelectItem>
              <SelectItem value="remote">Remote</SelectItem>
              <SelectItem value="hybrid">Hybrid</SelectItem>
              <SelectItem value="on_site">On-site</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="years">Minimum years</Label>
          <Input
            id="years"
            type="number"
            min={0}
            max={50}
            value={draft.experienceMin ?? ""}
            disabled={locked}
            onChange={(e) =>
              onPatch({ experienceMin: e.target.value === "" ? null : Number(e.target.value) })
            }
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="location">Location</Label>
          <Input
            id="location"
            value={draft.location ?? ""}
            disabled={locked}
            onChange={(e) => onPatch({ location: e.target.value || null })}
          />
        </div>
        <div className="space-y-1.5 md:col-span-2">
          <Label htmlFor="responsibilities">Responsibilities</Label>
          <Textarea
            id="responsibilities"
            rows={4}
            value={draft.responsibilities.join("\n")}
            disabled={locked}
            onChange={(e) =>
              onPatch({
                responsibilities: e.target.value
                  .split("\n")
                  .map((line) => line.trim())
                  .filter(Boolean),
              })
            }
            placeholder="One responsibility per line"
          />
        </div>
      </div>
      <div className="space-y-2">
        <Label>Requirements</Label>
        {draft.requirements.map((r, i) => (
          <div key={`${r.label}-${i}`} className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Select
              value={r.type}
              disabled={locked}
              onValueChange={(v) =>
                onPatch({
                  requirements: draft.requirements.map((x, j) =>
                    j === i ? { ...x, type: v as "required" | "preferred" } : x,
                  ),
                })
              }
            >
              <SelectTrigger className="w-full sm:w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="required">Required</SelectItem>
                <SelectItem value="preferred">Preferred</SelectItem>
              </SelectContent>
            </Select>
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Input
                value={r.label}
                disabled={locked}
                onChange={(e) =>
                  onPatch({
                    requirements: draft.requirements.map((x, j) =>
                      j === i ? { ...x, label: e.target.value } : x,
                    ),
                  })
                }
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label="Remove requirement"
                disabled={locked}
                onClick={() =>
                  onPatch({ requirements: draft.requirements.filter((_, j) => j !== i) })
                }
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          </div>
        ))}
        {!locked ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              onPatch({
                requirements: [
                  ...draft.requirements,
                  { type: "required", category: "skill", label: "" },
                ],
              })
            }
          >
            <Plus className="size-4" /> Add requirement
          </Button>
        ) : null}
      </div>
      {!job ? (
        <div className="flex flex-col gap-3 border-t border-border-default pt-4 sm:flex-row sm:flex-wrap">
          <Button onClick={() => onApprove(true)} disabled={busy}>
            Approve, publish, and find people
          </Button>
          <Button variant="outline" onClick={() => onApprove(false)} disabled={busy}>
            Save as draft and search
          </Button>
          <p className="w-full text-xs text-text-muted">
            Publishing lets you send invites from Livefolio. A draft can still be ranked and copied.
          </p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3 border-t border-border-default pt-4">
          <JobStatusBadge status={job.status} label={JOB_STATUS_LABELS[job.status] ?? job.status} />
          <Link
            className="text-body-sm underline"
            href={jobPath(orgSlug, job.id)}
          >
            Open {job.title}
          </Link>
          {job.status === "draft" || job.status === "paused" ? (
            <Button size="sm" onClick={onPublish} disabled={publishing || busy}>
              {publishing ? "Publishing…" : "Publish job"}
            </Button>
          ) : null}
          <Button size="sm" variant="outline" onClick={onRerun} disabled={busy}>
            Find people again
          </Button>
        </div>
      )}
    </CardContent>
    </Card>
  );
}
