import { describe, expect, test } from "bun:test";
import {
  DEFAULT_JOB_STAGES,
  JOB_STATUSES,
  firstStageForStatus,
  resolveStageChange,
} from "@/features/jobs/lib/stages";

const stages = DEFAULT_JOB_STAGES.map((stage, sortOrder) => ({
  ...stage,
  id: stage.name,
  sortOrder,
}));

describe("job stages", () => {
  test("every status has a default stage", () => {
    for (const status of JOB_STATUSES) {
      expect(firstStageForStatus(stages, status)).not.toBeNull();
    }
  });

  test("moving to a stage takes its status", () => {
    expect(
      resolveStageChange({
        stages,
        currentStageId: "Pending Approval",
        currentStatus: "draft",
        requestedStageId: "Active",
      }),
    ).toMatchObject({ ok: true, status: "published", stage: { id: "Active" } });
  });

  test("moving between two stages of one status keeps the status", () => {
    expect(
      resolveStageChange({
        stages,
        currentStageId: "Draft",
        currentStatus: "draft",
        requestedStageId: "Pending Approval",
      }),
    ).toMatchObject({ ok: true, status: "draft" });
  });

  test("a status-only change picks the first matching stage", () => {
    expect(
      resolveStageChange({
        stages,
        currentStageId: "Active",
        currentStatus: "published",
        requestedStatus: "draft",
      }),
    ).toMatchObject({ ok: true, stage: { id: "Draft" } });
  });

  test("saving without a real status change does not move the card", () => {
    expect(
      resolveStageChange({
        stages,
        currentStageId: "Pending Approval",
        currentStatus: "draft",
        requestedStatus: "draft",
      }),
    ).toMatchObject({ ok: true, stage: { id: "Pending Approval" } });
  });

  test("a job without a stage gets one from its status", () => {
    expect(
      resolveStageChange({ stages, currentStageId: null, currentStatus: "paused" }),
    ).toMatchObject({ ok: true, stage: { id: "On Hold" } });
  });

  test("rejects unknown stages, unknown statuses and conflicting requests", () => {
    const base = { stages, currentStageId: "Draft", currentStatus: "draft" };
    expect(resolveStageChange({ ...base, requestedStageId: "other-org" }).ok).toBe(false);
    expect(resolveStageChange({ ...base, requestedStatus: "archived" }).ok).toBe(false);
    expect(
      resolveStageChange({
        ...base,
        requestedStageId: "Active",
        requestedStatus: "closed",
      }).ok,
    ).toBe(false);
  });
});
