import { describe, expect, test } from "bun:test";
import { activeFilterCount, jobFilterParams, jobViewQuery, parseJobFilters, parseJobSort } from "./job-filters";

describe("job filters", () => {
  test("survive a round trip through the URL", () => {
    const filters = parseJobFilters({
      workspace: "w1",
      q: " backend & ops ",
      stage: "s1,s2",
      priority: "high,urgent",
      recruiter: "none",
      manager: "u2",
      department: "R&D",
      quiet: "1",
    });
    const params = Object.fromEntries(jobFilterParams(filters));
    expect(parseJobFilters(params)).toEqual(filters);
    expect(filters.q).toBe("backend & ops");
  });

  test("drop unknown statuses and priorities", () => {
    const filters = parseJobFilters({ status: "draft,hacked", priority: "high,nope" });
    expect(filters.statuses).toEqual(["draft"]);
    expect(filters.priorities).toEqual(["high"]);
  });

  test("an empty URL filters nothing", () => {
    const filters = parseJobFilters({});
    expect(jobFilterParams(filters).toString()).toBe("");
    expect(activeFilterCount(filters)).toBe(0);
  });

  test("search and workspace are not counted as filters", () => {
    expect(activeFilterCount(parseJobFilters({ q: "x", workspace: "w" }))).toBe(0);
    expect(activeFilterCount(parseJobFilters({ stage: "a,b", quiet: "1" }))).toBe(2);
  });

  test("sorting falls back to recent activity", () => {
    expect(parseJobSort({ sort: "password" })).toEqual({ sort: "activity", dir: "desc" });
    expect(parseJobSort({ sort: "title" })).toEqual({ sort: "title", dir: "asc" });
    expect(parseJobSort({ sort: "title", dir: "desc" })).toEqual({ sort: "title", dir: "desc" });
  });

  test("keeps a job field filter, even when the answer has a colon", () => {
    const field = { id: "f1", value: "Tier: 1, senior" };
    const params = jobFilterParams({ field });
    expect(parseJobFilters(Object.fromEntries(params)).field).toEqual(field);
    expect(parseJobFilters({ field: "f1" }).field).toBeNull();
  });
});

describe("saved views", () => {
  test("the same view always reads the same", () => {
    const saved = jobViewQuery({ view: "list", priority: "high", q: " ops ", page: "3", junk: "1" });
    expect(saved).toBe("q=ops&priority=high&view=list&sort=activity&dir=desc");
    expect(jobViewQuery(Object.fromEntries(new URLSearchParams(saved)))).toBe(saved);
  });

  test("sorting doesn't matter on the board", () => {
    expect(jobViewQuery({ sort: "title", dir: "asc" })).toBe("");
  });
});
