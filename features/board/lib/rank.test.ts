import { describe, expect, test } from "bun:test";
import { RANK_STEP, rankBetween, rankForTop } from "./rank";

describe("board ranks", () => {
  test("a new top card sorts before the current first card", () => {
    expect(rankForTop(null)).toBe(RANK_STEP);
    expect(rankForTop(10)).toBeLessThan(10);
  });

  test("a card dropped between two others lands between them", () => {
    const rank = rankBetween(1024, 2048)!;
    expect(rank).toBeGreaterThan(1024);
    expect(rank).toBeLessThan(2048);
    expect(rankBetween(1024, null)).toBeGreaterThan(1024);
  });

  test("always dropping in the same place stays ordered until renumbering", () => {
    let below = 2048;
    let moves = 0;
    for (;;) {
      const rank = rankBetween(1024, below);
      if (rank === null) break;
      expect(rank).toBeGreaterThan(1024);
      expect(rank).toBeLessThan(below);
      below = rank;
      moves += 1;
    }
    expect(moves).toBeGreaterThan(20);
  });

  test("equal numbers ask for renumbering", () => {
    expect(rankBetween(5, 5)).toBeNull();
  });
});
