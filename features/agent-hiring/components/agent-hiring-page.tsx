"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  PageHeader,
  PageSkeleton,
  QueryError,
} from "@/features/organization/components/workspace-ui";
import {
  WorkspaceSelect,
  useWorkspaceParam,
} from "@/features/organization/components/workspace-select";
import { newJobPath } from "@/features/organization/lib/paths";
import { useOrganization } from "@/features/organization/api/use-organization";
import { useCurrent } from "@/features/auth/api/use-current";
import { useCreateJob, useUpdateJob, type Job } from "@/features/jobs/api/use-jobs";
import {
  useAgentConfig,
  useDraftJob,
  useSendInvite,
  useShortlist,
  type ShortlistResponse,
} from "@/features/agent-hiring/api/use-agent-hiring";
import { draftToJobInput, type DraftJob } from "@/features/agent-hiring/lib/brief";
import {
  candidateKey,
  draftInvite,
  type ShortlistCandidate,
} from "@/features/agent-hiring/lib/shortlist";
import {
  agentSessionKey,
  clearAgentSession,
  jobStillExists,
  readAgentSession,
  writeAgentSession,
  type AgentInvite,
  type AgentJobRef,
  type AgentSession,
} from "@/features/agent-hiring/lib/session";
import { AgentBriefPanel } from "@/features/agent-hiring/components/agent-brief-panel";
import { AgentDraftPanel } from "@/features/agent-hiring/components/agent-draft-panel";
import { AgentProgress } from "@/features/agent-hiring/components/agent-progress";
import { AgentShortlistPanel } from "@/features/agent-hiring/components/agent-shortlist-panel";

const EMPTY_SESSION: AgentSession = {
  brief: "",
  draft: null,
  job: null,
  includeReferences: false,
  result: null,
  selected: {},
  invites: {},
};

function errorInfo(error: unknown) {
  const e = error as { message?: string; upgradeRequired?: boolean };
  return {
    message: e?.message ?? "Something went wrong",
    upgradeRequired: e?.upgradeRequired === true,
  };
}

function rememberJob(created: Job): AgentJobRef {
  return {
    id: created.id,
    title: created.title,
    slug: created.slug,
    status: created.status,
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
        description="Write what you need. The agent drafts the job, ranks people on proof of work, and prepares invites for you to send yourself."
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
  const updateJob = useUpdateJob(orgSlug);
  const shortlist = useShortlist(orgSlug, workspaceId);
  const sendInvite = useSendInvite(orgSlug, workspaceId);

  const sessionKey = agentSessionKey(orgSlug, workspaceId);
  const generation = useRef(0);
  const [ready, setReady] = useState(false);
  const [brief, setBrief] = useState("");
  const [draft, setDraft] = useState<DraftJob | null>(null);
  const [job, setJob] = useState<AgentJobRef | null>(null);
  const [includeReferences, setIncludeReferences] = useState(false);
  const [result, setResult] = useState<ShortlistResponse | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [invites, setInvites] = useState<Record<string, AgentInvite>>({});
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function restore() {
      const saved = readAgentSession(sessionKey);
      if (!saved) {
        if (!cancelled) setReady(true);
        return;
      }

      let jobRef = saved.job;
      if (jobRef) {
        const exists = await jobStillExists(jobRef.id);
        if (exists === "missing") jobRef = null;
      }

      if (cancelled) return;
      setBrief(saved.brief);
      setDraft(saved.draft);
      setJob(jobRef);
      setIncludeReferences(saved.includeReferences);
      setResult(jobRef ? saved.result : null);
      setSelected(jobRef ? saved.selected : {});
      setInvites(jobRef ? saved.invites : {});
      if (!jobRef && saved.job) {
        writeAgentSession(sessionKey, {
          brief: saved.brief,
          draft: saved.draft,
          job: null,
          includeReferences: saved.includeReferences,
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
    writeAgentSession(sessionKey, {
      brief,
      draft,
      job,
      includeReferences,
      result,
      selected,
      invites,
    });
  }, [ready, sessionKey, brief, draft, job, includeReferences, result, selected, invites]);

  function startOver() {
    generation.current += 1;
    clearAgentSession(sessionKey);
    setBrief(EMPTY_SESSION.brief);
    setDraft(EMPTY_SESSION.draft);
    setJob(EMPTY_SESSION.job);
    setIncludeReferences(EMPTY_SESSION.includeReferences);
    setResult(EMPTY_SESSION.result);
    setSelected(EMPTY_SESSION.selected);
    setInvites(EMPTY_SESSION.invites);
    setSearchError(null);
  }

  const llmOff = config.data ? !config.data.llmConfigured : false;
  const finding = createJob.isPending || shortlist.isPending;

  async function handleDraft() {
    const token = generation.current;
    try {
      const res = await draftJob.mutateAsync(brief);
      if (token !== generation.current) return;
      setDraft(res.draft);
    } catch (error) {
      if (token !== generation.current) return;
      toast.error(errorInfo(error).message);
    }
  }

  async function runShortlist(jobId: string, references = includeReferences) {
    const token = generation.current;
    setSearchError(null);
    try {
      const res = await shortlist.mutateAsync({
        jobId,
        includeReferences: references,
      });
      if (token !== generation.current) return;
      setResult(res);
      setSelected((prev) => {
        const next: Record<string, boolean> = {};
        for (const candidate of res.candidates) {
          const key = candidateKey(candidate);
          if (prev[key]) next[key] = true;
        }
        return next;
      });
    } catch (error) {
      if (token !== generation.current) return;
      const message = errorInfo(error).message;
      setSearchError(message);
      toast.error(message);
    }
  }

  async function handleApprove(publish: boolean) {
    if (!draft) return;
    if (!draft.title.trim() || !draft.summary.trim()) {
      toast.error("Add a title and a summary first.");
      return;
    }
    const token = generation.current;
    try {
      const created = await createJob.mutateAsync({
        ...draftToJobInput({
          ...draft,
          requirements: draft.requirements.filter((r) => r.label.trim()),
        }),
        workspaceId,
        status: publish ? "published" : "draft",
      });
      if (token !== generation.current) return;
      setJob(rememberJob(created));
      toast.success(publish ? "Job published" : "Draft saved");
      await runShortlist(created.id);
    } catch (error) {
      if (token !== generation.current) return;
      const info = errorInfo(error);
      toast.error(
        info.message,
        info.upgradeRequired
          ? { action: { label: "Upgrade", onClick: () => router.push(`/company/${orgSlug}/billing`) } }
          : undefined,
      );
    }
  }

  async function handlePublish() {
    if (!job) return;
    try {
      const updated = await updateJob.mutateAsync({
        id: job.id,
        data: { status: "published" },
      });
      setJob(rememberJob(updated));
      toast.success("Job published");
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

  function makeInvite(candidate: ShortlistCandidate): AgentInvite | null {
    if (!job) return null;
    return draftInvite({
      candidateName: candidate.name,
      source: candidate.source,
      jobTitle: job.title,
      orgName: org?.name ?? "our team",
      jobUrl: `${window.location.origin}/jobs/${job.slug}`,
      reasons: candidate.reasons,
      senderName: user?.name ?? "",
    });
  }

  function handleSelect(candidate: ShortlistCandidate, value: boolean) {
    const key = candidateKey(candidate);
    setSelected((prev) => ({ ...prev, [key]: value }));
    if (!value) return;
    setInvites((prev) => {
      if (prev[key]) return prev;
      const invite = makeInvite(candidate);
      return invite ? { ...prev, [key]: invite } : prev;
    });
  }

  async function send(candidate: ShortlistCandidate) {
    if (!job) return;
    const key = candidateKey(candidate);
    const inv = invites[key];
    if (!inv) {
      toast.error("Draft the invite before sending.");
      return;
    }
    try {
      await sendInvite.mutateAsync({
        jobId: job.id,
        source: candidate.source,
        ref: candidate.ref,
        subject: inv.subject,
        body: inv.body,
      });
      setInvites((prev) => ({ ...prev, [key]: { ...inv, sent: true } }));
      toast.success(`Invite sent to ${candidate.name}`);
    } catch (error) {
      toast.error(errorInfo(error).message);
    }
  }

  if (!ready) return <PageSkeleton />;

  return (
    <>
      {config.isError ? (
        <QueryError
          error={config.error}
          fallback="Could not check whether the hiring agent is ready."
          onRetry={() => void config.refetch()}
        />
      ) : null}

      {llmOff ? (
        <Alert>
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

      <AgentBriefPanel
        brief={brief}
        onBrief={setBrief}
        onDraft={() => void handleDraft()}
        drafting={draftJob.isPending}
        disabled={llmOff || config.isPending || config.isError}
        locked={Boolean(job)}
        canStartOver={Boolean(brief || draft || job || result)}
        onStartOver={startOver}
      />

      {draftJob.isPending ? (
        <AgentProgress
          title="Drafting the role from your brief"
          steps={["Read the brief", "Write the job title and description", "Pull out requirements"]}
          activeIndex={1}
        />
      ) : null}

      {draft && !draftJob.isPending ? (
        <AgentDraftPanel
          draft={draft}
          job={job}
          orgSlug={orgSlug}
          busy={finding}
          publishing={updateJob.isPending}
          onPatch={(patch) => setDraft((prev) => (prev ? { ...prev, ...patch } : prev))}
          onApprove={(publish) => void handleApprove(publish)}
          onPublish={() => void handlePublish()}
          onRerun={() => job && void runShortlist(job.id)}
        />
      ) : null}

      {finding ? (
        <AgentProgress
          title={createJob.isPending ? "Saving the job, then ranking people" : "Ranking people for this role"}
          steps={[
            "Save the job and extract the search profile",
            "Find applicants and people who opted in",
            "Rank on skills, proof of work, and references",
          ]}
          activeIndex={createJob.isPending ? 0 : 1}
        />
      ) : null}

      {job && searchError && !result && !finding ? (
        <QueryError
          error={new Error(searchError)}
          fallback="Could not find people for this job."
          onRetry={() => void runShortlist(job.id)}
        />
      ) : null}

      {result && job && !finding ? (
        <AgentShortlistPanel
          result={result}
          job={job}
          orgSlug={orgSlug}
          selected={selected}
          invites={invites}
          includeReferences={includeReferences}
          searching={shortlist.isPending}
          sending={sendInvite.isPending}
          searchError={searchError}
          onToggleReferences={(value) => {
            setIncludeReferences(value);
            void runShortlist(job.id, value);
          }}
          onRerun={() => void runShortlist(job.id)}
          onSelect={handleSelect}
          onInviteChange={(candidate, invite) =>
            setInvites((prev) => ({ ...prev, [candidateKey(candidate)]: invite }))
          }
          onSend={(candidate) => void send(candidate)}
        />
      ) : null}

      {job && !result && !finding && !searchError ? (
        <div className="flex justify-start">
          <Button variant="outline" onClick={() => void runShortlist(job.id)}>
            Find people for this job
          </Button>
        </div>
      ) : null}
    </>
  );
}
