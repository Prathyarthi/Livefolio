import { describe, expect, test } from "bun:test";
import { formatDays, median, stageTimes, type StageEvent, type StageJob } from "./stage-times";

const stages = [
  { id: "draft", name: "Draft", category: "draft" },
  { id: "active", name: "Active", category: "published" },
  { id: "hold", name: "On Hold", category: "paused" },
  { id: "closed", name: "Closed", category: "closed" },
];
const day = (n: number) => new Date(Date.UTC(2026, 0, 1 + n));
const now = day(100);

const job = (id: string, change: Partial<StageJob> = {}): StageJob => ({
  id,
  status: "draft",
  stageId: "draft",
  createdAt: day(0),
  publishedAt: null,
  lastActivityAt: day(0),
  ...change,
});
const created = (jobId: string, at: number): StageEvent => ({
  jobId,
  type: "job.created",
  payload: { title: "x", stage: "Draft" },
  createdAt: day(at),
});
const moved = (jobId: string, at: number, from: string, status: string): StageEvent => ({
  jobId,
  type: "job.stage_changed",
  payload: { from: { name: from, status }, to: { name: "x", status: "x" } },
  createdAt: day(at),
});
const run = (jobs: StageJob[], events: StageEvent[], since = 0) => {
  const result = stageTimes({ stages, jobs, events, since: day(since), now });
  const of = (id: string) => result.stages.find((stage) => stage.stageId === id);
  return { ...result, of };
};

test("median", () => {
  expect(median([])).toBeNull();
  expect(median([9, 1, 2])).toBe(2);
  expect(median([1, 3])).toBe(2);
});

describe("time in each stage", () => {
  test("counts from entering a stage to leaving it", () => {
    const { of } = run(
      [job("a", { status: "paused", stageId: "hold" })],
      [created("a", 10), moved("a", 14, "Draft", "draft"), moved("a", 34, "Active", "published")],
    );
    expect(of("draft")).toMatchObject({ usualDays: 4, stays: 1, jobsNow: 0 });
    expect(of("active")).toMatchObject({ usualDays: 20, stays: 1 });
    expect(of("hold")).toMatchObject({ usualDays: null, stays: 0, jobsNow: 1 });
    expect(of("closed")).toBeUndefined();
  });

  test("only stays that ended in the period, however long ago they began", () => {
    const events = [created("a", 1), moved("a", 5, "Draft", "draft"), moved("a", 60, "Active", "published")];
    const { of } = run([job("a", { status: "closed", stageId: "closed" })], events, 50);
    expect(of("draft")?.stays).toBe(0);
    expect(of("active")?.usualDays).toBe(55);
  });

  test("jobs from before moves were recorded use their own dates", () => {
    const old = job("a", { status: "closed", stageId: "closed", publishedAt: day(20) });
    expect(run([old], [moved("a", 50, "Active", "published")]).of("active")?.usualDays).toBe(30);
    // On hold has no date of its own, so it isn't guessed.
    expect(run([old], [moved("a", 50, "On Hold", "paused")]).of("hold")?.stays).toBe(0);
  });

  test("a renamed stage is still found when it's the only one of its kind", () => {
    const { of } = run([job("a")], [created("a", 0), moved("a", 6, "Live", "published")]);
    expect(of("active")?.stays).toBe(1);
  });
});

describe("stuck jobs", () => {
  test("without enough history, after 30 days", () => {
    const { stuck } = run([job("old", { createdAt: day(60) }), job("new", { createdAt: day(80) })], []);
    expect(stuck).toEqual([{ jobId: "old", stageId: "draft", days: 40 }]);
  });

  test("with history, after twice the usual time", () => {
    const done = ["a", "b", "c"].map((id) => job(id, { status: "closed", stageId: "closed" }));
    const history = done.flatMap(({ id }) => [created(id, 0), moved(id, 10, "Draft", "draft")]);
    const jobs = [...done, job("slow", { createdAt: day(75) }), job("fine", { createdAt: day(85) })];
    expect(run(jobs, history).stuck.map((item) => item.jobId)).toEqual(["slow"]);
  });

  test("moving a job starts the count again, and closed jobs never count", () => {
    const back = job("a", { status: "published", stageId: "active", publishedAt: day(1) });
    const closed = job("b", { status: "closed", stageId: "closed" });
    expect(run([back, closed], [moved("a", 95, "On Hold", "paused")]).stuck).toEqual([]);
  });
});

test("formatDays", () => {
  expect([0.4, 1.2, 12.4].map(formatDays)).toEqual(["Less than a day", "1 day", "12 days"]);
});
