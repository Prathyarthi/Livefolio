import { describe, expect, test } from "bun:test";
import {
  DEFAULT_JOB_STAGES,
  JOB_STATUSES,
  MAX_JOB_STAGES,
  checkStageList,
  firstStageForStatus,
  resolveStageChange,
  stagesAwaitingApproval,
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

  test("only draft stages after the first are waiting for approval", () => {
    const waiting = stagesAwaitingApproval([
      { id: "c", name: "Legal review", category: "draft", sortOrder: 3 },
      { id: "a", name: "Draft", category: "draft", sortOrder: 0 },
      { id: "b", name: "Pending Approval", category: "draft", sortOrder: 1 },
      { id: "d", name: "Active", category: "published", sortOrder: 4 },
    ]);
    expect(waiting.map((stage) => stage.name)).toEqual(["Pending Approval", "Legal review"]);
    expect(stagesAwaitingApproval([])).toEqual([]);
  });
});

describe("editing the stage list", () => {
  const list = stages.map(({ id, name, category }) => ({ id, name, category, jobLimit: null }));
  const extra = { name: "On site", category: "published", jobLimit: 3 };

  test("accepts new, renamed and reordered stages", () => {
    const next = [extra, ...list.map((s) => ({ ...s, name: ` ${s.name}! ` }))].reverse();
    const result = checkStageList(stages, next);
    expect(result.ok && result.stages.at(-1)).toEqual(extra);
    expect(result.ok && result.stages[0].name).toBe(`${list.at(-1)!.name}!`);
  });

  test("two stages can swap names", () => {
    const [a, b, ...rest] = list;
    const next = [{ ...a, name: b.name }, { ...b, name: a.name }, ...rest];
    expect(checkStageList(stages, next).ok).toBe(true);
  });

  test("refuses lists that would break the board", () => {
    const [first, ...rest] = list;
    const status = first.category === "closed" ? "draft" : "closed";
    const bad = [
      [...list, { ...extra, name: "  " }],
      [...list, { ...extra, name: first.name.toUpperCase() }],
      [...list, { ...extra, id: "another-company" }],
      [...list, { ...extra, category: "archived" }],
      [...list, { ...first, name: "Again" }],
      [{ ...first, category: status }, ...rest],
      list.filter((stage) => stage.category !== "published"),
      [...list, ...Array.from({ length: MAX_JOB_STAGES }, (_, i) => ({ ...extra, name: `S${i}` }))],
    ];
    for (const next of bad) expect(checkStageList(stages, next).ok).toBe(false);
  });
});
