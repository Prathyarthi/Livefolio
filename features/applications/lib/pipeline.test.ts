import { expect, test } from "bun:test";
import { TRACK_STAGES, describeTrack } from "./pipeline";

test("describes where candidates are, in pipeline order", () => {
  expect(describeTrack({ interview: 1, new: 3 })).toBe("3 new, 1 interview");
});

test("leaves out rejected candidates", () => {
  expect(TRACK_STAGES).not.toContain("rejected");
  expect(describeTrack({ rejected: 4 })).toBe("No candidates in progress");
});
