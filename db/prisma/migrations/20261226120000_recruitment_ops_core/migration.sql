-- Recruitment operations core: board stages, tasks, activity log, job ownership.
-- Additive, apart from making the legacy workspace slug optional.

-- AlterTable
ALTER TABLE "workspaces" ALTER COLUMN "slug" DROP NOT NULL;

-- AlterTable
ALTER TABLE "jobs" ADD COLUMN     "boardRank" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "hiringManagerId" TEXT,
ADD COLUMN     "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "priority" TEXT NOT NULL DEFAULT 'none',
ADD COLUMN     "recruiterId" TEXT,
ADD COLUMN     "stageId" TEXT;

-- CreateTable
CREATE TABLE "job_stages" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_stages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tasks" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "jobId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'todo',
    "priority" TEXT NOT NULL DEFAULT 'none',
    "dueDate" TIMESTAMP(3),
    "boardRank" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "assigneeId" TEXT,
    "createdById" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_events" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workspaceId" TEXT,
    "jobId" TEXT,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "actorId" TEXT,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "job_stages_organizationId_sortOrder_idx" ON "job_stages"("organizationId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "job_stages_organizationId_name_key" ON "job_stages"("organizationId", "name");

-- CreateIndex
CREATE INDEX "tasks_organizationId_status_dueDate_idx" ON "tasks"("organizationId", "status", "dueDate");

-- CreateIndex
CREATE INDEX "tasks_workspaceId_status_idx" ON "tasks"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "tasks_jobId_status_boardRank_idx" ON "tasks"("jobId", "status", "boardRank");

-- CreateIndex
CREATE INDEX "tasks_assigneeId_status_idx" ON "tasks"("assigneeId", "status");

-- CreateIndex
CREATE INDEX "activity_events_jobId_createdAt_idx" ON "activity_events"("jobId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "activity_events_organizationId_createdAt_idx" ON "activity_events"("organizationId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "activity_events_entityType_entityId_idx" ON "activity_events"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "jobs_stageId_boardRank_idx" ON "jobs"("stageId", "boardRank");

-- CreateIndex
CREATE INDEX "jobs_organizationId_lastActivityAt_idx" ON "jobs"("organizationId", "lastActivityAt");

-- CreateIndex
CREATE INDEX "jobs_recruiterId_idx" ON "jobs"("recruiterId");

-- CreateIndex
CREATE INDEX "jobs_hiringManagerId_idx" ON "jobs"("hiringManagerId");

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "job_stages"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_recruiterId_fkey" FOREIGN KEY ("recruiterId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_hiringManagerId_fkey" FOREIGN KEY ("hiringManagerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_stages" ADD CONSTRAINT "job_stages_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Default board stages for every organization
INSERT INTO "job_stages" ("id", "organizationId", "name", "category", "sortOrder", "updatedAt")
SELECT gen_random_uuid()::text, o."id", s."name", s."category", s."sortOrder", CURRENT_TIMESTAMP
FROM "organizations" o
CROSS JOIN (VALUES
    ('Draft', 'draft', 0),
    ('Pending Approval', 'draft', 1),
    ('Active', 'published', 2),
    ('On Hold', 'paused', 3),
    ('Closed', 'closed', 4)
) AS s("name", "category", "sortOrder");

-- Put each job in the first stage of its current status, newest first
UPDATE "jobs" j
SET "stageId" = placed."stageId",
    "boardRank" = placed."rank",
    "lastActivityAt" = j."updatedAt"
FROM (
    SELECT job."id",
           stage."id" AS "stageId",
           (ROW_NUMBER() OVER (PARTITION BY stage."id" ORDER BY job."updatedAt" DESC, job."id")) * 1024 AS "rank"
    FROM "jobs" job
    INNER JOIN "job_stages" stage
        ON stage."organizationId" = job."organizationId"
       AND stage."name" = CASE job."status"
            WHEN 'draft' THEN 'Draft'
            WHEN 'published' THEN 'Active'
            WHEN 'paused' THEN 'On Hold'
            WHEN 'closed' THEN 'Closed'
       END
) AS placed
WHERE placed."id" = j."id";
