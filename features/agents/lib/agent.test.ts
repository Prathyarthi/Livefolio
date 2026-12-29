import { describe, expect, test } from "bun:test";
import {
  AGENT_TEMPLATES,
  checkConfig,
  parseOutput,
  systemPrompt,
  type AgentConfig,
} from "./agent";

const config: AgentConfig = {
  target: "job",
  instructions: "Review this job",
  reads: ["jobs"],
  suggests: ["job_text", "task"],
};
const seen = {
  jobIds: new Set(["j-1"]),
  jobText: { description: "Old text", responsibilities: "", qualifications: "", benefits: "" },
};
const answer = (suggestions: unknown[], findings: unknown[] = []) =>
  parseOutput(JSON.stringify({ summary: "Done", findings, suggestions }), config, seen);

describe("checkConfig", () => {
  test("every template can be saved as it is", () => {
    for (const template of AGENT_TEMPLATES) expect(checkConfig(template.config).ok).toBe(true);
  });
  test("needs instructions and something to read", () => {
    expect(checkConfig({ ...config, instructions: " " }).ok).toBe(false);
    expect(checkConfig({ ...config, reads: [] }).ok).toBe(false);
    expect(checkConfig({ ...config, reads: ["salaries"] }).ok).toBe(false);
  });
  test("only an agent that reads one job can edit it", () => {
    expect(checkConfig({ ...config, target: "workspace" }).ok).toBe(false);
    expect(checkConfig({ ...config, reads: ["tasks"] }).ok).toBe(false);
  });
});

describe("parseOutput", () => {
  test("keeps the text the agent saw", () => {
    const edit = { type: "job_text", field: "description", value: "New text", reason: "Clearer" };
    expect(answer([edit])?.suggestions).toEqual([
      { ...edit, before: "Old text" } as never,
    ]);
  });
  test("drops what the agent may not suggest", () => {
    expect(answer([{ type: "message", to: "Sam", subject: "Hi", body: "Hello" }])?.suggestions).toEqual([]);
    expect(answer([{ type: "reject_candidate", id: "a-1" }])?.suggestions).toEqual([]);
    expect(answer([{ type: "job_text", field: "status", value: "published" }])?.suggestions).toEqual([]);
  });
  test("drops an edit that changes nothing", () => {
    expect(answer([{ type: "job_text", field: "description", value: "Old text" }])?.suggestions).toEqual([]);
  });
  test("a task can't point at a job the agent wasn't shown", () => {
    const task = (jobId: string) => answer([{ type: "task", jobId, title: "Call" }])?.suggestions[0];
    expect(task("j-1")).toMatchObject({ jobId: "j-1" });
    expect(task("j-other")).toMatchObject({ jobId: null });
  });
  test("one broken item doesn't cost the rest", () => {
    const result = answer([{ type: "task" }, { type: "task", title: "Call" }], [{}, { title: "Gap" }]);
    expect(result?.suggestions).toHaveLength(1);
    expect(result?.result.findings).toEqual([{ title: "Gap", detail: "" }]);
  });
  test("an answer without a summary isn't usable", () => {
    expect(parseOutput("Sorry, I can't.", config, seen)).toBeNull();
    expect(parseOutput('{"findings": []}', config, seen)).toBeNull();
  });
});

test("the prompt only offers what is allowed", () => {
  const prompt = systemPrompt({ ...config, suggests: ["task"] });
  expect(prompt).toContain('"type": "task"');
  expect(prompt).not.toContain('"type": "job_text"');
  expect(prompt).toContain("Never decide to hire or reject");
});
