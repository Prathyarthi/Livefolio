import { expect, test } from "bun:test";
import { DEFAULT_JOB_STAGES } from "@/features/jobs/lib/stages";
import { checkDefinition } from "./definition";
import { describeNextStep, describeTrigger, workflowTemplates } from "./describe";

const stages = DEFAULT_JOB_STAGES.map((stage, sortOrder) => ({
  ...stage,
  id: stage.name,
  sortOrder,
}));

test("every template can be saved as it is", () => {
  const context = {
    stageIds: new Set(stages.map((stage) => stage.id)),
    personIds: new Set<string>(),
    fields: [],
  };
  const templates = workflowTemplates(stages);
  expect(templates).toHaveLength(3);
  for (const { definition } of templates) {
    expect(checkDefinition(definition, context).ok).toBe(true);
  }
});

test("the approval template needs a stage to wait in", () => {
  const without = stages.filter((stage) => stage.name !== "Pending Approval");
  expect(workflowTemplates(without).map((item) => item.id)).toEqual(["checklist", "wrap-up"]);
});

test("describes the trigger and what approving does", () => {
  const { definition } = workflowTemplates(stages)[0];
  expect(describeTrigger(definition, stages)).toBe("A job enters Pending Approval");
  expect(describeNextStep(definition, 0, stages)).toBe("Approving moves it to Active.");
  expect(describeTrigger(definition, [])).toBe("A job enters a deleted stage");
});
