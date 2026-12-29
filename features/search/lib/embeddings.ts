import { createHash } from "node:crypto";
import type { ApplicationSnapshotData } from "@/features/applications/lib/types";
import type { JobSearchProfile } from "@/features/jobs/lib/search-profile";
import { stripRichTextToPlain } from "@/lib/rich-text";
import { capRepeatedTerms } from "@/features/search/lib/rank-fields";

export const FREE_EMBEDDING_MODEL = "nvidia/nemotron-3.5-embed-1b:free";
export const PROD_EMBEDDING_MODEL = "openai/text-embedding-3-small";

const OPENROUTER_EMBEDDINGS_URL = "https://openrouter.ai/api/v1/embeddings";
const MAX_INPUT_CHARS = 6000;
const EMBEDDING_TIMEOUT_MS = 15_000;

export type EmbeddingConfig = {
  model: string;
  zdr: boolean;
  configured: boolean;
};

/**
 * Dev/test defaults to the free NVIDIA model; production defaults to OpenAI
 * with OpenRouter Zero Data Retention (`zdr: true`) enforced.
 */
export function resolveEmbeddingConfig(
  env: Record<string, string | undefined> = process.env,
): EmbeddingConfig {
  const isProd = env.NODE_ENV === "production";
  const model =
    env.OPENROUTER_EMBEDDING_MODEL?.trim() ||
    (isProd ? PROD_EMBEDDING_MODEL : FREE_EMBEDDING_MODEL);
  const zdr =
    env.OPENROUTER_EMBEDDING_ZDR === "true"
      ? true
      : env.OPENROUTER_EMBEDDING_ZDR === "false"
        ? false
        : isProd;

  return {
    model,
    zdr,
    configured: Boolean(env.OPENROUTER_API_KEY?.trim()),
  };
}

export function embeddingContentHash(text: string, model: string): string {
  return createHash("sha256")
    .update(`${model}:${text}`)
    .digest("hex")
    .slice(0, 32);
}

export function vectorToPgLiteral(vec: number[]): string {
  return `[${vec.map((n) => (Number.isFinite(n) ? n : 0)).join(",")}]`;
}

export function cosineSimilarity(a: number[], b: number[]): number | null {
  if (a.length === 0 || a.length !== b.length) return null;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    normA += a[i]! * a[i]!;
    normB += b[i]! * b[i]!;
  }
  const denom = Math.sqrt(normA * normB);
  if (denom === 0) return null;
  return Math.max(-1, Math.min(1, dot / denom));
}

/**
 * PII-free candidate representation for semantic embeddings (no email, phone, or personal name).
 */
export function buildCandidateEmbeddingText(
  snapshot: ApplicationSnapshotData | null | undefined,
): string {
  if (!snapshot) return "";
  const parts: string[] = [];
  if (snapshot.profile.headline) parts.push(snapshot.profile.headline);
  if (snapshot.profile.summary) parts.push(snapshot.profile.summary);
  if (snapshot.skills.length > 0) {
    const uniqueSkills = Array.from(
      new Set(snapshot.skills.map((s) => s.name.trim()).filter(Boolean)),
    );
    parts.push(`Skills: ${uniqueSkills.join(", ")}`);
  }
  for (const exp of snapshot.experiences.slice(0, 5)) {
    parts.push(`${exp.role}: ${exp.description}`);
  }
  for (const proj of snapshot.projects.slice(0, 5)) {
    const stack = proj.techStack.length > 0 ? ` [${proj.techStack.join(", ")}]` : "";
    parts.push(`${proj.title}${stack}: ${proj.description}`);
  }
  for (const art of snapshot.articles.slice(0, 3)) {
    parts.push(`${art.title}: ${art.description}`);
  }
  const connected = snapshot.connectedPortfolio;
  if (connected) {
    const heading = [connected.title, connected.description].filter(Boolean).join(": ");
    if (heading) parts.push(`Portfolio: ${heading}`);
  }
  return capRepeatedTerms(
    parts
      .map((p) => stripRichTextToPlain(p).trim())
      .filter(Boolean)
      .join("\n"),
  ).slice(0, MAX_INPUT_CHARS);
}

/**
 * Skills-focused candidate text for per-term semantic matching.
 * Includes tech stacks and short experience/project blurbs so aliases like
 * "Amazon Web Services" still match a job term "AWS".
 */
export function buildCandidateSkillsText(
  snapshot: ApplicationSnapshotData | null | undefined,
): string {
  if (!snapshot) return "";
  const uniqueSkills = Array.from(
    new Set(snapshot.skills.map((s) => s.name.trim()).filter(Boolean)),
  );
  const parts: string[] = [
    snapshot.profile.headline ?? "",
    ...uniqueSkills,
    ...snapshot.projects.flatMap((p) => [p.title, ...p.techStack, p.description.slice(0, 180)]),
    ...snapshot.experiences.flatMap((e) => [e.role, e.description.slice(0, 180)]),
    ...snapshot.certifications.map((c) => c.name),
  ];
  return capRepeatedTerms(
    parts
      .map((p) => stripRichTextToPlain(p).trim())
      .filter(Boolean)
      .join(" | "),
  ).slice(0, 3000);
}

/**
 * Compare each job term to a candidate skills blob via embeddings.
 * Returns null when the embedding provider is unavailable.
 */
export async function computeSemanticTermScores(
  terms: string[],
  candidateSkillsText: string,
  config: EmbeddingConfig = resolveEmbeddingConfig(),
): Promise<Record<string, number> | null> {
  const unique = Array.from(
    new Set(terms.map((t) => t.trim()).filter((t) => t.length >= 2)),
  ).slice(0, 24);
  const skills = candidateSkillsText.trim();
  if (unique.length === 0 || !skills) return {};

  const vectors = await generateEmbeddings([...unique, skills], config);
  if (!vectors || vectors.length !== unique.length + 1) return null;
  const skillsVec = vectors[unique.length]!;
  const out: Record<string, number> = {};
  for (let i = 0; i < unique.length; i++) {
    const sim = cosineSimilarity(vectors[i]!, skillsVec);
    if (sim != null && sim > 0) out[unique[i]!] = sim;
  }
  return out;
}

/**
 * Batch version: embed job terms once, then each candidate skills text,
 * and return per-candidate term→similarity maps.
 */
export async function computeSemanticTermScoresBatch(
  terms: string[],
  candidates: Array<{ id: string; skillsText: string }>,
  config: EmbeddingConfig = resolveEmbeddingConfig(),
): Promise<Map<string, Record<string, number>> | null> {
  const unique = Array.from(
    new Set(terms.map((t) => t.trim()).filter((t) => t.length >= 2)),
  ).slice(0, 24);
  if (unique.length === 0 || candidates.length === 0) {
    return new Map(candidates.map((c) => [c.id, {}]));
  }

  const candidateTexts = candidates.map((c) => c.skillsText.trim() || " ");
  const vectors = await generateEmbeddings([...unique, ...candidateTexts], config);
  if (!vectors || vectors.length !== unique.length + candidates.length) return null;

  const termVecs = vectors.slice(0, unique.length);
  const out = new Map<string, Record<string, number>>();
  for (let c = 0; c < candidates.length; c++) {
    const skillsVec = vectors[unique.length + c]!;
    const scores: Record<string, number> = {};
    for (let t = 0; t < unique.length; t++) {
      const sim = cosineSimilarity(termVecs[t]!, skillsVec);
      if (sim != null && sim > 0) scores[unique[t]!] = sim;
    }
    out.set(candidates[c]!.id, scores);
  }
  return out;
}

export function buildJobEmbeddingText(job: {
  title: string;
  description?: string | null;
  searchProfile?: JobSearchProfile | null;
}): string {
  const parts: string[] = [job.title];
  const sp = job.searchProfile;
  if (sp) {
    if (sp.domains.length > 0) parts.push(`Domains: ${sp.domains.join(", ")}`);
    if (sp.mustHaves.length > 0) parts.push(`Must-haves: ${sp.mustHaves.join(", ")}`);
    if (sp.niceToHaves.length > 0) parts.push(`Nice-to-haves: ${sp.niceToHaves.join(", ")}`);
    if (sp.digest) parts.push(sp.digest);
  }
  if (job.description) {
    parts.push(stripRichTextToPlain(job.description).slice(0, 2000));
  }
  return parts
    .map((p) => stripRichTextToPlain(p).trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, MAX_INPUT_CHARS);
}

/**
 * Generates embeddings via OpenRouter. Returns null on missing key or upstream error
 * so callers can degrade gracefully to literal ranking.
 */
export async function generateEmbeddings(
  texts: string[],
  config: EmbeddingConfig = resolveEmbeddingConfig(),
): Promise<number[][] | null> {
  if (texts.length === 0 || !config.configured) return null;
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) return null;

  const cleaned = texts.map((t) => t.trim().slice(0, MAX_INPUT_CHARS) || " ");
  const payload: Record<string, unknown> = {
    model: config.model,
    input: cleaned,
  };
  if (config.zdr) {
    payload.provider = { zdr: true };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), EMBEDDING_TIMEOUT_MS);
    const res = await fetch(OPENROUTER_EMBEDDINGS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      return null;
    }

    const body = (await res.json()) as {
      data?: Array<{ index?: number; embedding?: number[] }>;
    };
    if (!Array.isArray(body.data) || body.data.length !== cleaned.length) {
      return null;
    }

    const sorted = [...body.data].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    const vectors = sorted.map((item) => item.embedding);
    if (vectors.some((v) => !Array.isArray(v) || v.length === 0)) {
      return null;
    }
    return vectors as number[][];
  } catch {
    return null;
  }
}
