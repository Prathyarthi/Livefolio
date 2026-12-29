-- Optional job limit per board stage, and saved views of the jobs page. Additive.

-- AlterTable
ALTER TABLE "job_stages" ADD COLUMN     "jobLimit" INTEGER;

-- CreateTable
CREATE TABLE "job_views" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_views_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "job_views_userId_idx" ON "job_views"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "job_views_organizationId_userId_name_key" ON "job_views"("organizationId", "userId", "name");

-- AddForeignKey
ALTER TABLE "job_views" ADD CONSTRAINT "job_views_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_views" ADD CONSTRAINT "job_views_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
