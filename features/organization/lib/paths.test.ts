import { describe, expect, test } from "bun:test";
import {
  legacyWorkspacePath,
  newJobPath,
  orgDashboardPath,
  orgJobsPath,
} from "./paths";

describe("legacyWorkspacePath", () => {
  test("keeps deep job links working", () => {
    expect(legacyWorkspacePath("acme", ["engineering", "jobs"])).toBe(
      "/company/acme/jobs",
    );
    expect(legacyWorkspacePath("acme", ["engineering", "jobs", "123"])).toBe(
      "/company/acme/jobs/123",
    );
    expect(
      legacyWorkspacePath("acme", ["eng", "jobs", "123", "applicants", "a1"]),
    ).toBe("/company/acme/jobs/123/applicants/a1");
  });

  test("sends other sections to their company page", () => {
    expect(legacyWorkspacePath("acme", ["eng", "talent"])).toBe(
      "/company/acme/talent",
    );
    expect(legacyWorkspacePath("acme", ["eng", "settings"])).toBe(
      "/company/acme/settings",
    );
  });

  test("falls back to the dashboard", () => {
    expect(legacyWorkspacePath("acme", ["eng"])).toBe("/company/acme/dashboard");
    expect(legacyWorkspacePath("acme", ["eng", "nope"])).toBe(
      "/company/acme/dashboard",
    );
  });

  test("never leaves the company, whatever the link contains", () => {
    expect(legacyWorkspacePath("acme", ["eng", "jobs", "../../x"])).toBe(
      "/company/acme/jobs/..%2F..%2Fx",
    );
  });
});

test("workspace is an optional filter", () => {
  expect(orgJobsPath("acme")).toBe("/company/acme/jobs");
  expect(orgJobsPath("acme", "w1")).toBe("/company/acme/jobs?workspace=w1");
  expect(newJobPath("acme", null)).toBe("/company/acme/jobs/new");
  expect(orgDashboardPath("acme", "w1")).toBe(
    "/company/acme/dashboard?workspace=w1",
  );
});
