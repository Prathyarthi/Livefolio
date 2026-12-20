-- Bring your own portfolio: connected external portfolio sites, verification, and viewer analytics.
ALTER TABLE "portfolio_views"
  ADD COLUMN IF NOT EXISTS "viewerUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "organizationId" TEXT,
  ADD COLUMN IF NOT EXISTS "organizationName" TEXT;

CREATE INDEX IF NOT EXISTS "portfolio_views_portfolioId_organizationId_idx"
  ON "portfolio_views" ("portfolioId", "organizationId");

CREATE TABLE IF NOT EXISTS "connected_portfolios" (
    "id" TEXT NOT NULL,
    "portfolioId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "platform" TEXT NOT NULL DEFAULT 'custom',
    "title" TEXT,
    "description" TEXT,
    "previewImageUrl" TEXT,
    "faviconUrl" TEXT,
    "extractedText" TEXT NOT NULL DEFAULT '',
    "fetchStatus" TEXT NOT NULL DEFAULT 'pending',
    "fetchError" TEXT,
    "lastFetchedAt" TIMESTAMP(3),
    "verificationToken" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "verifiedAt" TIMESTAMP(3),
    "verifiedMethod" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "connected_portfolios_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "connected_portfolios_portfolioId_key"
  ON "connected_portfolios" ("portfolioId");
CREATE INDEX IF NOT EXISTS "connected_portfolios_lastFetchedAt_idx"
  ON "connected_portfolios" ("lastFetchedAt");

ALTER TABLE "connected_portfolios"
  ADD CONSTRAINT "connected_portfolios_portfolioId_fkey"
  FOREIGN KEY ("portfolioId") REFERENCES "portfolios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "connected_portfolio_clicks" (
    "id" TEXT NOT NULL,
    "portfolioId" TEXT NOT NULL,
    "clickedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "viewerUserId" TEXT,
    "organizationId" TEXT,
    "organizationName" TEXT,

    CONSTRAINT "connected_portfolio_clicks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "connected_portfolio_clicks_portfolioId_clickedAt_idx"
  ON "connected_portfolio_clicks" ("portfolioId", "clickedAt");
CREATE INDEX IF NOT EXISTS "connected_portfolio_clicks_portfolioId_organizationId_idx"
  ON "connected_portfolio_clicks" ("portfolioId", "organizationId");

ALTER TABLE "connected_portfolio_clicks"
  ADD CONSTRAINT "connected_portfolio_clicks_portfolioId_fkey"
  FOREIGN KEY ("portfolioId") REFERENCES "portfolios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
