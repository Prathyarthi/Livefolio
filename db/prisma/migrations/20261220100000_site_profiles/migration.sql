-- Details read from a connected portfolio site, stored apart from the Livefolio's sections.
CREATE TABLE "site_profiles" (
    "id" TEXT NOT NULL,
    "connectedPortfolioId" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'reading',
    "error" TEXT,
    "readStartedAt" TIMESTAMP(3) NOT NULL,
    "readAt" TIMESTAMP(3),
    "name" TEXT NOT NULL DEFAULT '',
    "headline" TEXT NOT NULL DEFAULT '',
    "summary" TEXT NOT NULL DEFAULT '',
    "location" TEXT,
    "experiences" JSONB NOT NULL DEFAULT '[]',
    "educations" JSONB NOT NULL DEFAULT '[]',
    "skills" JSONB NOT NULL DEFAULT '[]',
    "projects" JSONB NOT NULL DEFAULT '[]',
    "certifications" JSONB NOT NULL DEFAULT '[]',
    "achievements" JSONB NOT NULL DEFAULT '[]',
    "socialProfiles" JSONB NOT NULL DEFAULT '[]',
    "customSections" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "site_profiles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "site_profiles_connectedPortfolioId_key" ON "site_profiles"("connectedPortfolioId");

ALTER TABLE "site_profiles" ADD CONSTRAINT "site_profiles_connectedPortfolioId_fkey" FOREIGN KEY ("connectedPortfolioId") REFERENCES "connected_portfolios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
