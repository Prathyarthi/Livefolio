import { expect, test } from "bun:test";
import { textBlocks } from "./text-blocks";

test("keeps paragraphs and lists apart", () => {
  expect(textBlocks("Intro\n\n**What you will do**\n\n- One\n- Two\n\nOutro\\")).toEqual([
    { type: "text", text: "Intro" },
    { type: "text", text: "**What you will do**" },
    { type: "list", items: ["One", "Two"] },
    { type: "text", text: "Outro" },
  ]);
});

test("one item per line is a list only where asked for", () => {
  expect(textBlocks("One\nTwo", { lines: true })).toEqual([{ type: "list", items: ["One", "Two"] }]);
  expect(textBlocks("One\nTwo")).toHaveLength(2);
  expect(textBlocks("Just one", { lines: true })).toEqual([{ type: "text", text: "Just one" }]);
});

test("empty text has no blocks", () => {
  expect(textBlocks(null)).toEqual([]);
  expect(textBlocks(" \n ")).toEqual([]);
});
