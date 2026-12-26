import { expect, test } from "bun:test";
import { DEFAULT_JOB_STAGES } from "@/features/jobs/lib/stages";
import { checkDefinition } from "./definition";
import { describeTrigger, workflowTemplates } from "./describe";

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
  expect(templates).toHaveLength(2);
  for (const { definition } of templates) {
    expect(checkDefinition(definition, context).ok).toBe(true);
  }
});

test("names the stage in the trigger", () => {
  const { definition } = workflowTemplates(stages)[1];
  expect(describeTrigger(definition, stages)).toBe("A job enters Closed");
  expect(describeTrigger(definition, [])).toBe("A job enters a deleted stage");
});
