-- Enable pgvector for semantic similarity search
CREATE EXTENSION IF NOT EXISTS vector;

-- Untyped vector columns allow switching between dev (2048-dim free model)
-- and production (1536-dim OpenAI ZDR model) without schema changes.
ALTER TABLE "portfolios"
  ADD COLUMN IF NOT EXISTS "embedding" vector,
  ADD COLUMN IF NOT EXISTS "embeddingModel" TEXT,
  ADD COLUMN IF NOT EXISTS "embeddingHash" TEXT;

ALTER TABLE "jobs"
  ADD COLUMN IF NOT EXISTS "embedding" vector,
  ADD COLUMN IF NOT EXISTS "embeddingModel" TEXT,
  ADD COLUMN IF NOT EXISTS "embeddingHash" TEXT;

ALTER TABLE "applications"
  ADD COLUMN IF NOT EXISTS "embedding" vector,
  ADD COLUMN IF NOT EXISTS "embeddingModel" TEXT,
  ADD COLUMN IF NOT EXISTS "embeddingHash" TEXT;

CREATE INDEX IF NOT EXISTS "portfolios_embedding_model_idx"
  ON "portfolios" ("openToWork", "isPublished", "embeddingModel");

CREATE INDEX IF NOT EXISTS "applications_job_embedding_model_idx"
  ON "applications" ("jobId", "embeddingModel");
