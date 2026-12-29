import { describe, expect, test } from "bun:test";
import { canDeleteTask, canEditTask, dueState, parseDueDate } from "./tasks";

const task = { createdById: "creator", assigneeId: "assignee" };

describe("task permissions", () => {
  test("people who run jobs can change any task", () => {
    for (const role of ["owner", "admin", "recruitment_lead", "recruiter"]) {
      expect(canEditTask(role, "someone", task)).toBe(true);
      expect(canDeleteTask(role, "someone", task)).toBe(true);
    }
  });

  test("a hiring manager can change only their own tasks", () => {
    expect(canEditTask("hiring_manager", "someone", task)).toBe(false);
    expect(canEditTask("hiring_manager", "assignee", task)).toBe(true);
    expect(canEditTask("hiring_manager", "creator", task)).toBe(true);
    expect(canDeleteTask("hiring_manager", "assignee", task)).toBe(false);
    expect(canDeleteTask("hiring_manager", "creator", task)).toBe(true);
  });

  test("an unassigned task belongs to nobody", () => {
    const open = { createdById: null, assigneeId: null };
    expect(canEditTask("hiring_manager", "someone", open)).toBe(false);
  });
});

describe("due dates", () => {
  test("accept real calendar days only", () => {
    expect(parseDueDate("2026-12-31")?.toISOString()).toBe("2026-12-31T00:00:00.000Z");
    expect(parseDueDate("2026-02-30")).toBeNull();
    expect(parseDueDate("tomorrow")).toBeNull();
    expect(parseDueDate(null)).toBeNull();
  });

  test("are overdue only once the day has passed", () => {
    const due = { dueDate: "2026-12-26T00:00:00.000Z", status: "todo" };
    expect(dueState(due, "2026-12-25")).toBe("upcoming");
    expect(dueState(due, "2026-12-26")).toBe("today");
    expect(dueState(due, "2026-12-27")).toBe("overdue");
    expect(dueState({ ...due, status: "done" }, "2026-12-27")).toBeNull();
    expect(dueState({ dueDate: null, status: "todo" }, "2026-12-27")).toBeNull();
  });
});
