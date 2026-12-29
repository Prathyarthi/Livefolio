"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Copy, Lock, Mail, Plus, Sparkles, Trash2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Field, FieldLabel, FieldTitle } from "@/components/ui/field";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import {
  PageHeader,
  PageSkeleton,
} from "@/features/organization/components/workspace-ui";
import {
  WorkspaceSelect,
  useWorkspaceParam,
} from "@/features/organization/components/workspace-select";
import { jobPath, newJobPath } from "@/features/organization/lib/paths";
import { useOrganization } from "@/features/organization/api/use-organization";
import { useCurrent } from "@/features/auth/api/use-current";
import { useCreateJob, type Job } from "@/features/jobs/api/use-jobs";
import {
  useAgentConfig,
  useDraftJob,
  useSendInvite,
  useShortlist,
  type ShortlistResponse,
} from "@/features/agent-hiring/api/use-agent-hiring";
import { draftToJobInput, type DraftJob } from "@/features/agent-hiring/lib/brief";
import { draftInvite, type ShortlistCandidate } from "@/features/agent-hiring/lib/shortlist";
import {
  agentSessionKey,
  clearAgentSession,
  readAgentSession,
  writeAgentSession,
  type AgentInvite,
  type AgentJobRef,
  type AgentSession,
} from "@/features/agent-hiring/lib/session";

type Invite = AgentInvite;

const EMPTY_SESSION: AgentSession = {
  brief: "",
  draft: null,
  job: null,
  result: null,
  selected: {},
  invites: {},
};

function errorInfo(error: unknown) {
  const e = error as { message?: string; upgradeRequired?: boolean; upgradeOrgSlug?: string };
  return {
    message: e?.message ?? "Something went wrong",
    upgradeRequired: e?.upgradeRequired === true,
  };
}

export function AgentHiringPage() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const { workspaces, workspace, setWorkspaceId, isLoading } =
    useWorkspaceParam(orgSlug);
  // With one workspace there is nothing to choose.
  const workspaceId =
    workspace?.id ?? (workspaces.length === 1 ? workspaces[0].id : null);

  if (isLoading) return <PageSkeleton />;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 md:p-8">
      <PageHeader
        title="Hiring agent"
        description="Write what you need in plain words. The agent drafts the job for you to approve, then finds people who opted in to be found for this role, and drafts invites you send yourself."
      />
      {workspaces.length === 0 ? (
        <p className="text-body-sm text-text-secondary">
          Every job belongs to a workspace, and you aren&apos;t in one yet. Create
          one, or ask an owner or admin to add you.
        </p>
      ) : null}
      {workspaces.length > 1 ? (
        <Field>
          <FieldLabel htmlFor="agent-workspace">Workspace for this job</FieldLabel>
          <WorkspaceSelect
            id="agent-workspace"
            workspaces={workspaces}
            value={workspaceId}
            onChange={setWorkspaceId}
            className="w-full sm:w-72"
          />
        </Field>
      ) : null}
      {workspaceId ? (
        <AgentHiringFlow
          key={workspaceId}
          orgSlug={orgSlug}
          workspaceId={workspaceId}
        />
      ) : null}
    </div>
  );
}

function AgentHiringFlow({
  orgSlug,
  workspaceId,
}: {
  orgSlug: string;
  workspaceId: string;
}) {
  const router = useRouter();
  const { data: org } = useOrganization(orgSlug);
  const { user } = useCurrent();
  const config = useAgentConfig();
  const draftJob = useDraftJob(orgSlug, workspaceId);
  const createJob = useCreateJob(orgSlug);
  const shortlist = useShortlist(orgSlug, workspaceId);
  const sendInvite = useSendInvite(orgSlug, workspaceId);

  const sessionKey = agentSessionKey(orgSlug, workspaceId);
  const [ready, setReady] = useState(false);
  const [brief, setBrief] = useState("");
  const [draft, setDraft] = useState<DraftJob | null>(null);
  const [job, setJob] = useState<AgentJobRef | null>(null);
  const [result, setResult] = useState<ShortlistResponse | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [invites, setInvites] = useState<Record<string, Invite>>({});

  useEffect(() => {
    let cancelled = false;
    async function restore() {
      const saved = readAgentSession(sessionKey);
      if (!saved) {
        if (!cancelled) setReady(true);
        return;
      }

      let jobRef = saved.job;
      // Deleting the job elsewhere left the tab session locked on a dead job id.
      if (jobRef) {
        try {
          const res = await fetch(`/api/jobs/id/${jobRef.id}`, { cache: "no-store" });
          if (!res.ok) {
            jobRef = null;
          }
        } catch {
          jobRef = null;
        }
      }

      if (cancelled) return;
      setBrief(saved.brief);
      setDraft(saved.draft);
      setJob(jobRef);
      setResult(jobRef ? saved.result : null);
      setSelected(jobRef ? saved.selected : {});
      setInvites(jobRef ? saved.invites : {});
      if (!jobRef && saved.job) {
        writeAgentSession(sessionKey, {
          brief: saved.brief,
          draft: saved.draft,
          job: null,
          result: null,
          selected: {},
          invites: {},
        });
      }
      setReady(true);
    }
    void restore();
    return () => {
      cancelled = true;
    };
  }, [sessionKey]);

  useEffect(() => {
    if (!ready) return;
    writeAgentSession(sessionKey, { brief, draft, job, result, selected, invites });
  }, [ready, sessionKey, brief, draft, job, result, selected, invites]);

  function rememberJob(created: Job): AgentJobRef {
    return {
      id: created.id,
      title: created.title,
      slug: created.slug,
      status: created.status,
    };
  }

  function startOver() {
    clearAgentSession(sessionKey);
    setBrief(EMPTY_SESSION.brief);
    setDraft(EMPTY_SESSION.draft);
    setJob(EMPTY_SESSION.job);
    setResult(EMPTY_SESSION.result);
    setSelected(EMPTY_SESSION.selected);
    setInvites(EMPTY_SESSION.invites);
  }

  const llmOff = config.data ? !config.data.llmConfigured : false;

  async function handleDraft() {
    try {
      const res = await draftJob.mutateAsync(brief);
      setDraft(res.draft);
    } catch (error) {
      toast.error(errorInfo(error).message);
    }
  }

  async function handleApprove(publish: boolean) {
    if (!draft) return;
    if (!draft.title.trim() || !draft.summary.trim()) {
      toast.error("Add a title and a summary first.");
      return;
    }
    try {
      const created = await createJob.mutateAsync({
        ...draftToJobInput({
          ...draft,
          requirements: draft.requirements.filter((r) => r.label.trim()),
        }),
        workspaceId,
        status: publish ? "published" : "draft",
      });
      setJob(rememberJob(created));
      toast.success(publish ? "Job published" : "Draft saved");
      const res = await shortlist.mutateAsync(created.id);
      setResult(res);
    } catch (error) {
      const info = errorInfo(error);
      toast.error(
        info.message,
        info.upgradeRequired
          ? { action: { label: "Upgrade", onClick: () => router.push(`/company/${orgSlug}/billing`) } }
          : undefined,
      );
    }
  }

  function key(c: ShortlistCandidate) {
    return `${c.source}:${c.ref}`;
  }

  function draftInvites() {
    if (!result || !job) return;
    const next: Record<string, Invite> = { ...invites };
    for (const c of result.candidates) {
      const k = key(c);
      if (!selected[k] || next[k]) continue;
      next[k] = draftInvite({
        candidateName: c.name,
        source: c.source,
        jobTitle: job.title,
        orgName: org?.name ?? "our team",
        jobUrl: `${window.location.origin}/jobs/${job.slug}`,
        reasons: c.reasons,
        senderName: user?.name ?? "",
      });
    }
    setInvites(next);
  }

  async function send(c: ShortlistCandidate) {
    if (!job) return;
    const inv = invites[key(c)];
    try {
      await sendInvite.mutateAsync({
        jobId: job.id,
        source: c.source,
        ref: c.ref,
        subject: inv.subject,
        body: inv.body,
      });
      setInvites((prev) => ({ ...prev, [key(c)]: { ...inv, sent: true } }));
      toast.success(`Invite sent to ${c.name}`);
    } catch (error) {
      toast.error(errorInfo(error).message);
    }
  }

  function patchDraft(patch: Partial<DraftJob>) {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  }

  const selectedCount = Object.values(selected).filter(Boolean).length;

  if (!ready) return <PageSkeleton />;

  return (
    <>
      {llmOff ? (
        <Alert>
          <Sparkles className="size-4" />
          <AlertTitle>Hiring agent is not configured</AlertTitle>
          <AlertDescription>
            <p>
              Drafting needs an AI key on the server (OPENROUTER_API_KEY). You can still{" "}
              <Link className="underline" href={newJobPath(orgSlug, workspaceId)}>
                create a job by hand
              </Link>
              .
            </p>
          </AlertDescription>
        </Alert>
      ) : null}

      {/* Step 1: describe */}
      <Card>
        <CardContent className="flex flex-col gap-3">
          <Label htmlFor="brief">1. What do you need?</Label>
          <Textarea
            id="brief"
            rows={4}
            value={brief}
            maxLength={4000}
            onChange={(e) => setBrief(e.target.value)}
            placeholder="e.g. Need someone to fix our onboarding drop-off. Remote, mid-level."
            disabled={llmOff || Boolean(job)}
          />
          <div className="flex flex-wrap items-center gap-3">
          <Button
            onClick={handleDraft}
            disabled={llmOff || draftJob.isPending || brief.trim().length < 12 || Boolean(job)}
          >
            {draftJob.isPending ? "Drafting…" : draft ? "Redraft" : "Draft the job"}
          </Button>
          {brief || draft || job || result ? (
            <Button variant="ghost" onClick={startOver}>
              Start over
            </Button>
          ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Step 2: review draft */}
      {draft ? (
        <Card>
          <CardContent className="flex flex-col gap-4">
            <p className="font-medium text-text-primary">2. Review the draft</p>
            <div className="grid gap-4 md:grid-cols-2">
              <Field className="md:col-span-2">
                <FieldLabel htmlFor="title">Title</FieldLabel>
                <Input
                  id="title"
                  value={draft.title}
                  disabled={Boolean(job)}
                  onChange={(e) => patchDraft({ title: e.target.value })}
                />
              </Field>
              <Field className="md:col-span-2">
                <FieldLabel htmlFor="summary">Summary</FieldLabel>
                <Textarea
                  id="summary"
                  rows={5}
                  value={draft.summary}
                  disabled={Boolean(job)}
                  onChange={(e) => patchDraft({ summary: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="workplace">Workplace</FieldLabel>
                <Select
                  value={draft.workplaceType ?? "unset"}
                  disabled={Boolean(job)}
                  onValueChange={(v) =>
                    patchDraft({ workplaceType: v === "unset" ? null : (v as DraftJob["workplaceType"]) })
                  }
                >
                  <SelectTrigger id="workplace">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="unset">Not set</SelectItem>
                    <SelectItem value="remote">Remote</SelectItem>
                    <SelectItem value="hybrid">Hybrid</SelectItem>
                    <SelectItem value="on_site">On-site</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="years">Minimum years</FieldLabel>
                <Input
                  id="years"
                  type="number"
                  min={0}
                  max={50}
                  value={draft.experienceMin ?? ""}
                  disabled={Boolean(job)}
                  onChange={(e) =>
                    patchDraft({ experienceMin: e.target.value === "" ? null : Number(e.target.value) })
                  }
                />
              </Field>
              <Field className="md:col-span-2">
                <FieldLabel htmlFor="location">Location</FieldLabel>
                <Input
                  id="location"
                  value={draft.location ?? ""}
                  disabled={Boolean(job)}
                  onChange={(e) => patchDraft({ location: e.target.value || null })}
                />
              </Field>
            </div>
            <Field>
              <FieldTitle>Requirements</FieldTitle>
              {draft.requirements.map((r, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Select
                    value={r.type}
                    disabled={Boolean(job)}
                    onValueChange={(v) =>
                      patchDraft({
                        requirements: draft.requirements.map((x, j) =>
                          j === i ? { ...x, type: v as "required" | "preferred" } : x,
                        ),
                      })
                    }
                  >
                    <SelectTrigger className="w-36">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="required">Required</SelectItem>
                      <SelectItem value="preferred">Preferred</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    value={r.label}
                    disabled={Boolean(job)}
                    onChange={(e) =>
                      patchDraft({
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
                    disabled={Boolean(job)}
                    onClick={() =>
                      patchDraft({ requirements: draft.requirements.filter((_, j) => j !== i) })
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
              {!job ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    patchDraft({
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
            </Field>
            {!job ? (
              <div className="flex flex-wrap gap-3 border-t border-border-default pt-4">
                <Button
                  onClick={() => handleApprove(true)}
                  disabled={createJob.isPending || shortlist.isPending}
                >
                  Approve, publish and find candidates
                </Button>
                <Button
                  variant="outline"
                  onClick={() => handleApprove(false)}
                  disabled={createJob.isPending || shortlist.isPending}
                >
                  Save as draft and find candidates
                </Button>
              </div>
            ) : (
              <p className="text-body-sm text-text-secondary">
                Saved as{" "}
                <Link
                  className="underline"
                  href={jobPath(orgSlug, job.id)}
                >
                  {job.title}
                </Link>{" "}
                ({job.status}).
              </p>
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* Step 3: shortlist */}
      {shortlist.isPending ? (
        <p role="status" className="flex items-center gap-2 text-sm text-text-secondary">
          <Spinner aria-hidden />
          Searching people who opted in to be found…
        </p>
      ) : null}
      {result ? (
        <Card>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="font-medium text-text-primary">3. Shortlist</p>
                <p className="text-body-sm text-text-secondary">
                  {result.talentSearch
                    ? `Found ${result.candidates.length} people who match this role.`
                    : "Talent search is on Pro and above."}
                </p>
              </div>
              <Button onClick={draftInvites} disabled={selectedCount === 0} variant="outline">
                <Mail className="size-4" /> Draft invites ({selectedCount})
              </Button>
            </div>
            {!result.talentSearch ? (
              <Alert>
                <Lock className="size-4" />
                <AlertTitle>Talent search is on Pro and above</AlertTitle>
                <AlertDescription>
                  <p>
                    The hiring agent only looks for people who opted in to be found.{" "}
                    <Link className="underline" href={`/company/${orgSlug}/billing`}>
                      Upgrade in Billing
                    </Link>
                    .
                  </p>
                </AlertDescription>
              </Alert>
            ) : null}
            {result.talentSearch && result.candidates.length === 0 ? (
              <p className="text-body-sm text-text-secondary">
                No one open to work matched this role.
              </p>
            ) : null}
            <ul className="space-y-3">
              {result.candidates.map((c) => {
                const k = key(c);
                const inv = invites[k];
                return (
                  <li key={k} className="space-y-3 rounded-[var(--radius-md)] border border-border-default p-3">
                    <div className="flex items-start gap-3">
                      <Checkbox
                        checked={Boolean(selected[k])}
                        onCheckedChange={(v) => setSelected((prev) => ({ ...prev, [k]: v === true }))}
                        aria-label={`Select ${c.name}`}
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-text-primary">{c.name}</span>
                          <Badge variant={c.source === "applicant" ? "default" : "secondary"}>
                            {c.label}
                          </Badge>
                          {c.appliedTo ? (
                            <span className="text-xs text-text-secondary">applied to {c.appliedTo}</span>
                          ) : null}
                        </div>
                        {c.headline ? (
                          <p className="truncate text-body-sm text-text-secondary">{c.headline}</p>
                        ) : null}
                        {c.reasons.length ? (
                          <ul className="list-disc pl-5 text-body-sm text-text-secondary">
                            {c.reasons.slice(0, 4).map((r) => (
                              <li key={r}>{r}</li>
                            ))}
                          </ul>
                        ) : null}
                        <div className="flex gap-3 text-xs">
                          {c.source === "applicant" && c.appliedJobId ? (
                            <Link
                              className="underline"
                              href={jobPath(orgSlug, c.appliedJobId, "applicants", c.ref)}
                            >
                              View application
                            </Link>
                          ) : null}
                          {c.portfolioSiteUrl ? (
                            <a className="underline" href={c.portfolioSiteUrl} target="_blank" rel="noreferrer">
                              View portfolio
                            </a>
                          ) : c.livefolioUrl ? (
                            <a className="underline" href={c.livefolioUrl} target="_blank" rel="noreferrer">
                              View Livefolio
                            </a>
                          ) : null}
                        </div>
                      </div>
                      <span className="text-xl font-semibold tabular-nums text-text-primary">{c.score}</span>
                    </div>
                    {inv ? (
                      <div className="space-y-2 border-t border-border-default pt-3">
                        <Input
                          aria-label="Subject"
                          value={inv.subject}
                          onChange={(e) =>
                            setInvites((prev) => ({ ...prev, [k]: { ...inv, subject: e.target.value } }))
                          }
                        />
                        <Textarea
                          aria-label="Message"
                          rows={8}
                          value={inv.body}
                          onChange={(e) =>
                            setInvites((prev) => ({ ...prev, [k]: { ...inv, body: e.target.value } }))
                          }
                        />
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            onClick={() => send(c)}
                            disabled={inv.sent || sendInvite.isPending || job?.status !== "published"}
                          >
                            <Mail className="size-4" /> {inv.sent ? "Sent" : "Send"}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              await navigator.clipboard.writeText(`${inv.subject}\n\n${inv.body}`);
                              toast.success("Copied");
                            }}
                          >
                            <Copy className="size-4" /> Copy
                          </Button>
                          {job?.status !== "published" ? (
                            <span className="self-center text-xs text-text-secondary">
                              Publish the job to send from Livefolio.
                            </span>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
