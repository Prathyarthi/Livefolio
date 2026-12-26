-- Jobs no longer wait for approval. Anything in Pending Approval goes back to the
-- company's first draft stage. A company with no other draft stage keeps it.
UPDATE "jobs" j
SET "stageId" = d."id"
FROM "job_stages" p
CROSS JOIN LATERAL (
  SELECT s."id" FROM "job_stages" s
  WHERE s."organizationId" = p."organizationId" AND s."category" = 'draft' AND s."id" <> p."id"
  ORDER BY s."sortOrder" LIMIT 1
) d
WHERE p."name" = 'Pending Approval' AND p."category" = 'draft' AND j."stageId" = p."id";

DELETE FROM "job_stages" p
WHERE p."name" = 'Pending Approval' AND p."category" = 'draft'
  AND EXISTS (
    SELECT 1 FROM "job_stages" s
    WHERE s."organizationId" = p."organizationId" AND s."category" = 'draft' AND s."id" <> p."id"
  );

DROP TABLE "workflow_approvals";

UPDATE "workflow_runs"
SET "status" = 'cancelled', "runAt" = NULL, "finishedAt" = COALESCE("finishedAt", CURRENT_TIMESTAMP)
WHERE "status" IN ('approval', 'rejected');

DROP INDEX "workflow_runs_active_key";
CREATE UNIQUE INDEX "workflow_runs_active_key" ON "workflow_runs"("workflowId", "jobId", COALESCE("applicationId", '')) WHERE "status" = 'queued';

DELETE FROM "activity_events" WHERE "type" LIKE 'approval.%';
DELETE FROM "notifications" WHERE "type" = 'workflow.approval';
DELETE FROM "notification_preferences" WHERE "type" = 'workflow.approval';
