import { prisma } from "@/lib/prisma";
import {
  applicationSnapshotInclude,
  portfolioToSnapshot,
  type ApplicationSnapshotData,
} from "@/features/applications/lib/snapshot";
import {
  buildCandidateEmbeddingText,
  embeddingContentHash,
  generateEmbeddings,
  resolveEmbeddingConfig,
  vectorToPgLiteral,
} from "@/features/search/lib/embeddings";

const BATCH_SIZE = 16;

function parsePgVector(raw: string | null | undefined): number[] | null {
  if (!raw || raw.length < 2) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) return null;
  const nums = trimmed
    .slice(1, -1)
    .split(",")
    .map((s) => Number(s));
  if (nums.length === 0 || nums.some((n) => !Number.isFinite(n))) return null;
  return nums;
}

/**
 * Ensures the job has a current pgvector embedding for the active embedding model.
 */
export async function ensureJobEmbedding(
  jobId: string,
  text: string,
): Promise<number[] | null> {
  const config = resolveEmbeddingConfig();
  if (!config.configured || !text.trim()) return null;

  const hash = embeddingContentHash(text, config.model);
  const existing = await prisma.$queryRaw<
    Array<{ embeddingHash: string | null; embeddingModel: string | null; vec: string | null }>
  >`
    SELECT "embeddingHash", "embeddingModel", "embedding"::text AS vec
    FROM "jobs"
    WHERE "id" = ${jobId}
    LIMIT 1
  `;

  const row = existing[0];
  if (
    row &&
    row.embeddingModel === config.model &&
    row.embeddingHash === hash &&
    row.vec
  ) {
    return parsePgVector(row.vec);
  }

  const vectors = await generateEmbeddings([text], config);
  const vec = vectors?.[0];
  if (!vec) return null;

  const literal = vectorToPgLiteral(vec);
  await prisma.$executeRaw`
    UPDATE "jobs"
    SET "embedding" = ${literal}::vector,
        "embeddingModel" = ${config.model},
        "embeddingHash" = ${hash}
    WHERE "id" = ${jobId}
  `;
  return vec;
}

/**
 * Lazily embeds published open-to-work portfolios that are missing an embedding
 * for the active model (capped per request to keep latency predictable).
 */
export async function ensureOpenToWorkPortfolioEmbeddings(
  limit = 48,
): Promise<void> {
  const config = resolveEmbeddingConfig();
  if (!config.configured) return;

  const staleRows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT "id"
    FROM "portfolios"
    WHERE "openToWork" = true
      AND "isPublished" = true
      AND "slug" IS NOT NULL
      AND "resumeReviewStatus" <> 'pending'
      AND (
        "embedding" IS NULL
        OR "embeddingModel" IS NULL
        OR "embeddingModel" <> ${config.model}
        OR "embeddingHash" IS NULL
      )
    ORDER BY "updatedAt" DESC, "id" ASC
    LIMIT ${limit}
  `;

  if (staleRows.length === 0) return;

  const stale = await prisma.portfolio.findMany({
    where: { id: { in: staleRows.map((r) => r.id) } },
    include: applicationSnapshotInclude,
  });

  for (let i = 0; i < stale.length; i += BATCH_SIZE) {
    const chunk = stale.slice(i, i + BATCH_SIZE);
    const prepared = chunk.map((row) => {
      const text = buildCandidateEmbeddingText(portfolioToSnapshot(row));
      return {
        id: row.id,
        text,
        hash: embeddingContentHash(text, config.model),
      };
    });

    const vectors = await generateEmbeddings(
      prepared.map((p) => p.text),
      config,
    );
    if (!vectors) break;

    await Promise.all(
      prepared.map((item, idx) => {
        const vec = vectors[idx];
        if (!vec) return Promise.resolve();
        const literal = vectorToPgLiteral(vec);
        return prisma.$executeRaw`
          UPDATE "portfolios"
          SET "embedding" = ${literal}::vector,
              "embeddingModel" = ${config.model},
              "embeddingHash" = ${item.hash}
          WHERE "id" = ${item.id}
        `;
      }),
    );
  }
}

/**
 * pgvector cosine similarity recall over published open-to-work portfolios.
 * Returns a Map<portfolioId, similarity (0..1)>.
 */
export async function querySimilarOpenToWorkPortfolios(
  queryVector: number[],
  limit = 60,
  minSimilarity = 0.28,
): Promise<Map<string, number>> {
  const config = resolveEmbeddingConfig();
  const literal = vectorToPgLiteral(queryVector);
  const rows = await prisma.$queryRaw<Array<{ id: string; similarity: number }>>`
    SELECT "id", (1 - ("embedding" <=> ${literal}::vector))::float8 AS similarity
    FROM "portfolios"
    WHERE "openToWork" = true
      AND "isPublished" = true
      AND "slug" IS NOT NULL
      AND "resumeReviewStatus" <> 'pending'
      AND "embeddingModel" = ${config.model}
      AND "embedding" IS NOT NULL
    ORDER BY "embedding" <=> ${literal}::vector ASC
    LIMIT ${limit}
  `;

  const out = new Map<string, number>();
  for (const row of rows) {
    if (Number.isFinite(row.similarity) && row.similarity >= minSimilarity) {
      out.set(row.id, Math.max(0, Math.min(1, row.similarity)));
    }
  }
  return out;
}

/**
 * Lazily embeds application snapshots for a job and returns a Map<applicationId, similarity>
 * against the job's pgvector embedding.
 */
export async function ensureApplicationSimilarities(
  jobId: string,
  jobVector: number[],
  apps: Array<{ id: string; snapshot: ApplicationSnapshotData }>,
): Promise<Map<string, number>> {
  const config = resolveEmbeddingConfig();
  if (!config.configured || apps.length === 0) return new Map();

  const existing = await prisma.$queryRaw<
    Array<{ id: string; embeddingModel: string | null; embeddingHash: string | null }>
  >`
    SELECT "id", "embeddingModel", "embeddingHash"
    FROM "applications"
    WHERE "jobId" = ${jobId}
  `;
  const existingMap = new Map(existing.map((r) => [r.id, r]));

  const toEmbed = apps
    .map((app) => {
      const text = buildCandidateEmbeddingText(app.snapshot);
      const hash = embeddingContentHash(text, config.model);
      const row = existingMap.get(app.id);
      const fresh =
        row && row.embeddingModel === config.model && row.embeddingHash === hash;
      return { id: app.id, text, hash, fresh };
    })
    .filter((item) => !item.fresh && item.text.length > 0);

  for (let i = 0; i < toEmbed.length; i += BATCH_SIZE) {
    const chunk = toEmbed.slice(i, i + BATCH_SIZE);
    const vectors = await generateEmbeddings(
      chunk.map((c) => c.text),
      config,
    );
    if (!vectors) break;

    await Promise.all(
      chunk.map((item, idx) => {
        const vec = vectors[idx];
        if (!vec) return Promise.resolve();
        const literal = vectorToPgLiteral(vec);
        return prisma.$executeRaw`
          UPDATE "applications"
          SET "embedding" = ${literal}::vector,
              "embeddingModel" = ${config.model},
              "embeddingHash" = ${item.hash}
          WHERE "id" = ${item.id}
        `;
      }),
    );
  }

  const literal = vectorToPgLiteral(jobVector);
  const sims = await prisma.$queryRaw<Array<{ id: string; similarity: number }>>`
    SELECT "id", (1 - ("embedding" <=> ${literal}::vector))::float8 AS similarity
    FROM "applications"
    WHERE "jobId" = ${jobId}
      AND "embeddingModel" = ${config.model}
      AND "embedding" IS NOT NULL
  `;

  const out = new Map<string, number>();
  for (const row of sims) {
    if (Number.isFinite(row.similarity)) {
      out.set(row.id, Math.max(0, Math.min(1, row.similarity)));
    }
  }
  return out;
}
