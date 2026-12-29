import { describe, expect, test } from "bun:test";
import { cardPlace, columnOf, moveCard } from "@/features/board/lib/move";

const board = [
  { id: "draft", items: [{ id: "a" }, { id: "b" }, { id: "c" }] },
  { id: "active", items: [{ id: "d" }] },
  { id: "closed", items: [] as Array<{ id: string }> },
];
const ids = (columns: typeof board) =>
  columns.map((column) => column.items.map((item) => item.id).join(""));

describe("board moves", () => {
  test("reorders within a column", () => {
    expect(ids(moveCard(board, "a", "draft", 2))).toEqual(["bca", "d", ""]);
    expect(ids(moveCard(board, "c", "draft", 0))).toEqual(["cab", "d", ""]);
  });

  test("moves between columns, including an empty one", () => {
    expect(ids(moveCard(board, "b", "active", 0))).toEqual(["ac", "bd", ""]);
    expect(ids(moveCard(board, "b", "active", 99))).toEqual(["ac", "db", ""]);
    expect(ids(moveCard(board, "d", "closed", 0))).toEqual(["abc", "", "d"]);
  });

  test("leaves the original untouched and ignores unknown ids", () => {
    moveCard(board, "a", "closed", 0);
    expect(ids(board)).toEqual(["abc", "d", ""]);
    expect(ids(moveCard(board, "zz", "active", 0))).toEqual(["abc", "d", ""]);
    expect(ids(moveCard(board, "a", "zz", 0))).toEqual(["abc", "d", ""]);
  });

  test("reports the card above, which is what the API stores", () => {
    expect(cardPlace(board, "a")).toEqual({ columnId: "draft", afterId: null });
    expect(cardPlace(board, "c")).toEqual({ columnId: "draft", afterId: "b" });
    expect(cardPlace(board, "zz")).toBeNull();
  });

  test("finds a column by its own id or by a card in it", () => {
    expect(columnOf(board, "closed")?.id).toBe("closed");
    expect(columnOf(board, "d")?.id).toBe("active");
    expect(columnOf(board, "zz")).toBeUndefined();
  });
});
