import { describe, expect, test } from "bun:test";
import {
  checkDefinition,
  matchesCondition,
  usesStage,
  type ConditionJob,
  type WorkflowDefinition,
} from "./definition";

const job: ConditionJob = {
  department: "Engineering",
  priority: "high",
  employmentType: null,
  workplaceType: "remote",
  recruiterId: "u-1",
  hiringManagerId: null,
  customFields: [{ id: "f-budget", label: "Budget", value: "120" }],
};

const context = {
  stageIds: new Set(["pending", "active", "draft"]),
  personIds: new Set(["u-1"]),
  fields: [],
};

const approval: WorkflowDefinition = {
  trigger: { type: "stage", stageId: "pending" },
  conditions: [],
  steps: [
    { type: "approval", approver: "hiring_manager", dueDays: 2, rejectStageId: "draft" },
    { type: "move", stageId: "active" },
  ],
};

describe("matchesCondition", () => {
  test("ignores case", () => {
    expect(matchesCondition(job, { field: "department", op: "is", value: "engineering" })).toBe(true);
  });
  test("an empty value only passes is not", () => {
    expect(matchesCondition(job, { field: "hiringManagerId", op: "is", value: "u-1" })).toBe(false);
    expect(matchesCondition(job, { field: "hiringManagerId", op: "is_not", value: "u-1" })).toBe(true);
    expect(matchesCondition(job, { field: "employmentType", op: "at_least", value: "0" })).toBe(false);
  });
  test("compares numbers as numbers", () => {
    const field = "field:f-budget";
    expect(matchesCondition(job, { field, op: "at_least", value: "99" })).toBe(true);
    expect(matchesCondition(job, { field, op: "at_most", value: "99" })).toBe(false);
  });
});

describe("checkDefinition", () => {
  test("accepts the approval workflow", () => {
    expect(checkDefinition(approval, context).ok).toBe(true);
  });
  test("refuses stages and people from elsewhere", () => {
    const with_ = (change: Partial<WorkflowDefinition>) =>
      checkDefinition({ ...approval, ...change }, context).ok;
    expect(with_({ trigger: { type: "stage", stageId: "other" } })).toBe(false);
    expect(with_({ steps: [{ type: "move", stageId: "other" }] })).toBe(false);
    expect(with_({ steps: [{ type: "notify", to: "u-2", message: "Hi" }] })).toBe(false);
    expect(with_({ steps: [{ type: "assign", role: "recruiter", userId: "u-2" }] })).toBe(false);
    expect(with_({ conditions: [{ field: "field:gone", op: "is", value: "1" }] })).toBe(false);
    expect(with_({ conditions: [{ field: "title", op: "is", value: "1" }] })).toBe(false);
  });
  test("names the step that isn't filled in", () => {
    const steps = [approval.steps[1], { type: "task", title: " ", assignee: null, dueDays: null }];
    expect(checkDefinition({ ...approval, steps }, context)).toEqual({
      ok: false,
      error: "Fill in everything for step 2",
    });
  });
  test("needs at least one step", () => {
    expect(checkDefinition({ ...approval, steps: [] }, context).ok).toBe(false);
  });
});

test("usesStage finds triggers, moves and rejections", () => {
  expect(["pending", "active", "draft"].every((id) => usesStage(approval, id))).toBe(true);
  expect(usesStage(approval, "closed")).toBe(false);
  expect(usesStage(null, "pending")).toBe(false);
});
