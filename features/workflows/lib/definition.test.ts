import { describe, expect, test } from "bun:test";
import {
  checkDefinition,
  matchesCondition,
  usesAgent,
  usesIntegration,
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
  integrations: new Map([["i-slack", "slack"], ["i-hook", "webhook"]]),
  agentIds: new Set(["a-1"]),
};

const example: WorkflowDefinition = {
  trigger: { type: "stage", stageId: "pending" },
  conditions: [],
  steps: [
    { type: "notify", to: "hiring_manager", message: "Have a look" },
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
  test("accepts a complete workflow", () => {
    expect(checkDefinition(example, context).ok).toBe(true);
  });
  test("refuses stages and people from elsewhere", () => {
    const with_ = (change: Partial<WorkflowDefinition>) =>
      checkDefinition({ ...example, ...change }, context).ok;
    expect(with_({ trigger: { type: "stage", stageId: "other" } })).toBe(false);
    expect(with_({ steps: [{ type: "move", stageId: "other" }] })).toBe(false);
    expect(with_({ steps: [{ type: "notify", to: "u-2", message: "Hi" }] })).toBe(false);
    expect(with_({ steps: [{ type: "assign", role: "recruiter", userId: "u-2" }] })).toBe(false);
    expect(with_({ conditions: [{ field: "field:gone", op: "is", value: "1" }] })).toBe(false);
    expect(with_({ conditions: [{ field: "title", op: "is", value: "1" }] })).toBe(false);
  });
  test("names the step that isn't filled in", () => {
    const steps = [example.steps[1], { type: "task", title: " ", assignee: null, dueDays: null }];
    expect(checkDefinition({ ...example, steps }, context)).toEqual({
      ok: false,
      error: "Fill in everything for step 2",
    });
  });
  test("needs at least one step", () => {
    expect(checkDefinition({ ...example, steps: [] }, context).ok).toBe(false);
  });
});

test("an agent step needs an agent the workflow can use", () => {
  const withAgent = (agentId: string) => ({ ...example, steps: [{ type: "agent", agentId }] });
  expect(checkDefinition(withAgent("a-1"), context).ok).toBe(true);
  expect(checkDefinition(withAgent("a-2"), context).ok).toBe(false);
  expect(usesAgent(withAgent("a-1"), "a-1")).toBe(true);
  expect(usesAgent(example, "a-1")).toBe(false);
});

test("usesStage finds triggers and moves", () => {
  expect(["pending", "active"].every((id) => usesStage(example, id))).toBe(true);
  expect(usesStage(example, "closed")).toBe(false);
  expect(usesStage(null, "pending")).toBe(false);
});

describe("steps that send outside Livefolio", () => {
  const check = (trigger: WorkflowDefinition["trigger"], step: WorkflowDefinition["steps"][number]) =>
    checkDefinition({ trigger, conditions: [], steps: [step] }, context).ok;

  test("an integration has to be available, and of the right kind", () => {
    const slack = (integrationId: string) =>
      check({ type: "created" }, { type: "slack", integrationId, message: "Hi" });
    expect(slack("i-slack")).toBe(true);
    expect(slack("i-hook")).toBe(false);
    expect(slack("i-other-company")).toBe(false);
  });

  test("a candidate can only be emailed when someone applied", () => {
    const email = { type: "email", to: "candidate", subject: "Hi", message: "Hello" } as const;
    expect(check({ type: "application" }, email)).toBe(true);
    expect(check({ type: "created" }, email)).toBe(false);
  });

  test("usesIntegration finds the steps that send to it", () => {
    const raw = {
      trigger: { type: "created" },
      conditions: [],
      steps: [{ type: "webhook", integrationId: "i-hook" }],
    };
    expect(usesIntegration(raw, "i-hook")).toBe(true);
    expect(usesIntegration(raw, "i-slack")).toBe(false);
  });
});
