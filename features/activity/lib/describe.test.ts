import { describe, expect, test } from "bun:test";
import { describeActivity } from "@/features/activity/lib/describe";
import { ACTIVITY_TYPES } from "@/features/activity/lib/types";

const say = (type: string, payload: unknown, applicantName: string | null = null) =>
  describeActivity({ type, payload, applicantName });

describe("activity sentences", () => {
  test("says when a move made the job public", () => {
    const draft = { name: "Pending Approval", status: "draft" };
    const live = { name: "Active", status: "published" };
    expect(say("job.stage_changed", { from: draft, to: live })).toBe(
      "moved this job from Pending Approval to Active, which made it public",
    );
    expect(say("job.stage_changed", { from: live, to: { name: null, status: "closed" } })).toBe(
      "moved this job from Active to Closed",
    );
  });

  test("names edited fields once", () => {
    expect(say("job.updated", { fields: ["title", "salaryMin", "salaryMax"] })).toBe(
      "edited the title and salary",
    );
  });

  test("covers assigning and unassigning", () => {
    expect(say("job.assigned", { role: "hiring_manager", from: null, to: "Hana" })).toBe(
      "made Hana the hiring manager",
    );
    expect(say("job.assigned", { role: "recruiter", from: "Ravi", to: null })).toBe(
      "removed Ravi as recruiter",
    );
  });

  test("still reads well once the application is gone", () => {
    expect(say("application.submitted", {}, "Maya Iyer")).toBe("Maya Iyer applied");
    expect(say("application.submitted", {})).toBe("A candidate who withdrew applied");
    expect(say("application.note_added", {})).toBe("left a note on a candidate who withdrew");
  });

  test("has a sentence for every type, and a fallback for unknown ones", () => {
    const payload = {
      title: "T",
      fields: ["title"],
      from: { name: "A", status: "draft" },
      to: { name: "B", status: "draft" },
    };
    for (const type of ACTIVITY_TYPES) {
      expect(say(type, payload, "Maya").length).toBeGreaterThan(5);
    }
    expect(say("workflow.started", {})).toBe("made a change");
  });
});
