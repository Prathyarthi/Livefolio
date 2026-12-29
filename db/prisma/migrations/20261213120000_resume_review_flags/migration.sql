-- Resume import review flags for hidden text and prompt injection.
ALTER TABLE "portfolios"
  ADD COLUMN IF NOT EXISTS "resumeHiddenTextFound" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "resumeHiddenTextChars" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "resumeInjectionFlagged" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "resumeReviewStatus" TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS "resumeReviewReason" TEXT,
  ADD COLUMN IF NOT EXISTS "resumeReviewedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "portfolios_resumeReviewStatus_idx"
  ON "portfolios" ("resumeReviewStatus");
