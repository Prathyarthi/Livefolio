-- Preserve whether a resume date was a year, month, or full day.
ALTER TABLE "experiences"
  ADD COLUMN IF NOT EXISTS "startDatePrecision" TEXT,
  ADD COLUMN IF NOT EXISTS "endDatePrecision" TEXT;

ALTER TABLE "educations"
  ADD COLUMN IF NOT EXISTS "startDatePrecision" TEXT,
  ADD COLUMN IF NOT EXISTS "endDatePrecision" TEXT;

ALTER TABLE "certifications"
  ADD COLUMN IF NOT EXISTS "issueDatePrecision" TEXT;

ALTER TABLE "achievements"
  ADD COLUMN IF NOT EXISTS "datePrecision" TEXT;
