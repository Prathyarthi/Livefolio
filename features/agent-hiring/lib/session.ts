import type { DraftJob } from "@/features/agent-hiring/lib/brief";
import type { ShortlistCandidate } from "@/features/agent-hiring/lib/shortlist";

export type AgentJobRef = {
  id: string;
  title: string;
  slug: string;
  status: "draft" | "published" | "paused" | "closed";
};

export type AgentInvite = { subject: string; body: string; sent?: boolean };

export type AgentSession = {
  brief: string;
  draft: DraftJob | null;
  job: AgentJobRef | null;
  includeReferences: boolean;
  result: {
    job: { id: string; title: string };
    rankingVersion: string;
    talentSearch: boolean;
    includeReferences?: boolean;
    pools: { applicants: number; sourced: number };
    candidates: ShortlistCandidate[];
  } | null;
  selected: Record<string, boolean>;
  invites: Record<string, AgentInvite>;
};

export function agentSessionKey(orgSlug: string, workspaceSlug: string) {
  return `livefolio.agentHiring.${orgSlug}.${workspaceSlug}`;
}

const JOB_STATUSES = new Set(["draft", "published", "paused", "closed"]);

function asDraft(value: unknown): DraftJob | null {
  if (!value || typeof value !== "object") return null;
  const draft = value as Partial<DraftJob>;
  if (typeof draft.title !== "string" || typeof draft.summary !== "string") return null;
  if (!Array.isArray(draft.requirements) || !Array.isArray(draft.responsibilities)) return null;
  return draft as DraftJob;
}

function asJob(value: unknown): AgentJobRef | null {
  if (!value || typeof value !== "object") return null;
  const job = value as Partial<AgentJobRef>;
  if (!job.id || !job.title || !job.slug || !job.status || !JOB_STATUSES.has(job.status)) {
    return null;
  }
  return { id: job.id, title: job.title, slug: job.slug, status: job.status };
}

function asRecord<T>(value: unknown): Record<string, T> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, T>;
}

/** Restores a tab session. Returns null when the payload is missing or unusable. */
export function parseAgentSession(raw: string | null): AgentSession | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<AgentSession>;
    if (typeof data.brief !== "string") return null;
    if (data.draft != null && !asDraft(data.draft)) return null;
    return {
      brief: data.brief,
      draft: asDraft(data.draft),
      job: asJob(data.job),
      includeReferences: data.includeReferences === true,
      result: data.result && Array.isArray(data.result.candidates) ? data.result : null,
      selected: asRecord<boolean>(data.selected),
      invites: asRecord<AgentInvite>(data.invites),
    };
  } catch {
    return null;
  }
}

export function readAgentSession(key: string): AgentSession | null {
  if (typeof window === "undefined") return null;
  return parseAgentSession(window.sessionStorage.getItem(key));
}

export function writeAgentSession(key: string, session: AgentSession) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(session));
  } catch {
    // Quota or private-mode failures should not break the hiring flow.
  }
}

export function clearAgentSession(key: string) {
  window.sessionStorage.removeItem(key);
}

/** Only a missing job should drop the saved shortlist. Network errors keep it. */
export async function jobStillExists(jobId: string): Promise<"ok" | "missing" | "unknown"> {
  try {
    const res = await fetch(`/api/jobs/id/${jobId}`, { cache: "no-store" });
    if (res.ok) return "ok";
    if (res.status === 404) return "missing";
    return "unknown";
  } catch {
    return "unknown";
  }
}