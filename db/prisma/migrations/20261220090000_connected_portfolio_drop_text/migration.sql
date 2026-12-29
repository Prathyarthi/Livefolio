-- Site details are read when the candidate applies and kept only in that application's snapshot.
ALTER TABLE "connected_portfolios" DROP COLUMN IF EXISTS "extractedText";
