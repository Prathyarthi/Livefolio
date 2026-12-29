-- Let candidates choose whether their connected site or their Livefolio template is primary.
ALTER TABLE "connected_portfolios"
  ADD COLUMN IF NOT EXISTS "isPrimary" BOOLEAN NOT NULL DEFAULT false;
