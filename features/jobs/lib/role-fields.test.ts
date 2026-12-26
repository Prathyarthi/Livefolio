import { describe, expect, test } from "bun:test";
import { applyWorkspaceFields } from "./role-fields";

const eng = [{ id: "e1", label: "Team size" }, { id: "e2", label: "On call" }];
const sales = [{ id: "s1", label: "Territory" }];

describe("applyWorkspaceFields", () => {
  test("adds the workspace's fields to an empty form", () => {
    expect(applyWorkspaceFields([], eng)).toEqual([
      { id: "e1", label: "Team size", value: "" },
      { id: "e2", label: "On call", value: "" },
    ]);
  });

  test("changing workspace drops only the fields left empty", () => {
    const filled = [
      { id: "e1", label: "Team size", value: "8" },
      { id: "e2", label: "On call", value: "" },
      { id: "mine", label: "Visa", value: "" },
    ];
    expect(applyWorkspaceFields(filled, sales, eng)).toEqual([
      { id: "e1", label: "Team size", value: "8" },
      { id: "mine", label: "Visa", value: "" },
      { id: "s1", label: "Territory", value: "" },
    ]);
  });

  test("does not repeat a field that is already there", () => {
    const current = [{ id: "x", label: "team SIZE", value: "8" }];
    expect(applyWorkspaceFields(current, eng).map((f) => f.label)).toEqual([
      "team SIZE",
      "On call",
    ]);
  });

  test("ignores fields without a label", () => {
    expect(applyWorkspaceFields([], [{ label: " " }, {}])).toEqual([]);
  });

  test("a renamed field keeps its answer", () => {
    const current = [{ id: "e1", label: "Squad", value: "8" }];
    expect(applyWorkspaceFields(current, [eng[0]])).toEqual([
      { id: "e1", label: "Team size", value: "8" },
    ]);
  });

  test("team-only answers don't follow a job to another workspace", () => {
    const filled = [{ id: "b", label: "Budget", value: "90000" }];
    const internal = [{ id: "b", label: "Budget", internal: true }];
    expect(applyWorkspaceFields(filled, sales, internal).map((f) => f.label)).toEqual([
      "Territory",
    ]);
  });
});
