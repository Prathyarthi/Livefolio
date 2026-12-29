import { describe, expect, test } from "bun:test";
import {
  checkJobFieldDefs,
  checkJobFieldValues,
  missingJobFields,
  parseJobFieldDefs,
  publicJobFields,
  type JobFieldDef,
} from "@/features/jobs/lib/job-fields";
import { toPublicJob } from "@/features/jobs/lib/public-job";

const def = (id: string, label: string, more: Partial<JobFieldDef> = {}): JobFieldDef => ({
  id,
  label,
  type: "text",
  options: [],
  required: false,
  internal: false,
  ...more,
});
const budget = def("b", "Budget", { type: "number", internal: true, required: true });
const level = def("l", "Level", { type: "choice", options: ["L1", "L2"] });
const start = def("s", "Start date", { type: "date" });
const defs = [budget, level, start];

describe("field definitions", () => {
  test("reads the older name-only ones as optional public text", () => {
    expect(parseJobFieldDefs([{ id: "a", label: "Travel" }, { label: " " }, null])).toEqual([
      def("a", "Travel"),
    ]);
  });

  test("refuses repeated names and lists without options", () => {
    expect(checkJobFieldDefs([], [def("a", "Travel"), def("b", "travel ")]).ok).toBe(false);
    expect(checkJobFieldDefs([], [{ ...level, options: [" "] }]).ok).toBe(false);
    expect(checkJobFieldDefs([], "nope").ok).toBe(false);
  });

  test("remembers deleted and renamed team-only fields", () => {
    const removed = checkJobFieldDefs(defs, [level]);
    expect(removed.ok && removed.fields).toEqual([level, { ...budget, removed: true }]);
    const renamed = checkJobFieldDefs(defs, [{ ...budget, label: "Cost" }]);
    expect(renamed.ok && renamed.fields.map((f) => [f.label, Boolean(f.removed)])).toEqual([
      ["Cost", false],
      ["Budget", true],
    ]);
  });
});

describe("answers", () => {
  test("checks each type", () => {
    const good = [
      { id: "b", label: "Budget", value: "90000" },
      { id: "l", label: "Level", value: "L2" },
      { id: "s", label: "Start date", value: "2027-01-31" },
    ];
    expect(checkJobFieldValues(defs, good)).toEqual({ ok: true, values: good });
    for (const [i, value] of ["lots", "L9", "soon"].entries()) {
      expect(checkJobFieldValues(defs, [{ ...good[i], value }]).ok).toBe(false);
    }
  });

  test("a saved answer survives its option being deleted", () => {
    const old = [{ id: "l", label: "Level", value: "L0" }];
    expect(checkJobFieldValues(defs, old, old).ok).toBe(true);
    expect(checkJobFieldValues(defs, old, []).ok).toBe(false);
  });

  test("ties an answer to its field by name, and keeps one-off details", () => {
    const result = checkJobFieldValues(defs, [
      { id: "x", label: "budget", value: "5" },
      { id: "y", label: "Visa", value: "Sponsored" },
      { id: "z", label: "Empty", value: " " },
    ]);
    expect(result.ok && result.values).toEqual([
      { id: "b", label: "Budget", value: "5" },
      { id: "y", label: "Visa", value: "Sponsored" },
    ]);
  });

  test("lists required fields that are empty", () => {
    expect(missingJobFields(defs, [])).toEqual(["Budget"]);
    expect(missingJobFields(defs, [{ id: "b", label: "Budget", value: "1" }])).toEqual([]);
    expect(missingJobFields([{ ...budget, removed: true }], [])).toEqual([]);
  });
});

describe("what candidates see", () => {
  const values = [
    { id: "b", label: "Budget", value: "90000" },
    { id: "old", label: "BUDGET", value: "80000" },
    { id: "s", label: "Start date", value: "2027-01-31" },
    { id: "y", label: "Visa", value: "Sponsored" },
  ];

  test("never includes team-only answers, even after the field is deleted", () => {
    for (const list of [defs, [level, start, { ...budget, removed: true }]]) {
      expect(publicJobFields(list, values).map((f) => [f.label, f.value])).toEqual([
        ["Start date", "Jan 31, 2027"],
        ["Visa", "Sponsored"],
      ]);
    }
  });

  test("the public job drops the workspace it was filtered with", () => {
    const job = toPublicJob({
      title: "Engineer",
      customFields: values,
      workspace: { customJobFields: defs },
    });
    expect(JSON.stringify(job)).not.toMatch(/budget|workspace/i);
  });
});
