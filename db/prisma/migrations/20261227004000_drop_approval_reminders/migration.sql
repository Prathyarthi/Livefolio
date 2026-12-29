-- Approvals no longer send reminders. A run waiting for one is only moved on by a person.
ALTER TABLE "workflow_approvals" DROP COLUMN "dueAt";
UPDATE "workflow_runs" SET "runAt" = NULL WHERE "status" = 'approval';
