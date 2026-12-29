import { describe, expect, test } from "bun:test";
import { PUBLIC_JOB_SELECT } from "@/features/jobs/lib/public-job";

describe("PUBLIC_JOB_SELECT", () => {
  test("never exposes internal hiring fields", () => {
    const internal = [
      "createdById",
      "organizationId",
      "workspaceId",
      "workspace",
      "searchProfile",
      "embeddingModel",
      "embeddingHash",
      "stageId",
      "stage",
      "priority",
      "recruiterId",
      "recruiter",
      "hiringManagerId",
      "hiringManager",
      "boardRank",
      "lastActivityAt",
      "tasks",
      "activity",
    ];
    const exposed = Object.keys(PUBLIC_JOB_SELECT);
    expect(exposed.filter((key) => internal.includes(key))).toEqual([]);
  });

  test("keeps the fields the public job page renders", () => {
    expect(PUBLIC_JOB_SELECT).toMatchObject({
      title: true,
      description: true,
      status: true,
      customFields: true,
      screeningQuestions: true,
      applicationDeadline: true,
    });
  });
});
