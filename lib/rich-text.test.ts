import { describe, expect, test } from "bun:test";
import {
  inlineRichTextToSafeHtml,
  repairLegacyEmphasis,
} from "@/lib/rich-text";

describe("repairLegacyEmphasis", () => {
  test("restores a dropped opening bold marker", () => {
    expect(
      repairLegacyEmphasis("Hello** there, I am Prathyarthi."),
    ).toBe("**Hello** there, I am Prathyarthi.");
  });

  test("restores a dropped opening bold+italic marker", () => {
    expect(repairLegacyEmphasis("Co-founder*** and CTO")).toBe(
      "***Co-founder*** and CTO",
    );
  });

  test("leaves balanced markers and code alone", () => {
    expect(repairLegacyEmphasis("**Hello** there")).toBe("**Hello** there");
    expect(repairLegacyEmphasis("**_Co-founder_**")).toBe("**_Co-founder_**");
    expect(repairLegacyEmphasis("**What you will do**")).toBe("**What you will do**");
    expect(repairLegacyEmphasis("a **b c** d **e f** g")).toBe("a **b c** d **e f** g");
    expect(repairLegacyEmphasis("**run `npm i` first**")).toBe("**run `npm i` first**");
    expect(repairLegacyEmphasis("Hello** and World** too")).toBe("**Hello** and **World** too");
    expect(repairLegacyEmphasis("**one two**\nHello** there")).toBe("**one two**\n**Hello** there");
    expect(repairLegacyEmphasis("`Hello**` and Hello**")).toBe(
      "`Hello**` and **Hello**",
    );
  });
});

describe("inlineRichTextToSafeHtml", () => {
  test("renders a legacy Hello** sentence as bold", () => {
    const html = inlineRichTextToSafeHtml(
      "Hello** there, I am Prathyarthi.",
    );
    expect(html).toContain("<strong>Hello</strong>");
    expect(html).not.toContain("Hello**");
  });

  test("renders bold and italic from nested underscore markers", () => {
    const html = inlineRichTextToSafeHtml("**_Co-founder_** and **_CTO_**");
    expect(html).toContain("<strong><em>Co-founder</em></strong>");
    expect(html).toContain("<strong><em>CTO</em></strong>");
  });

  test("renders already-balanced bold and italic", () => {
    const html = inlineRichTextToSafeHtml("***Co-founder*** and ***CTO***");
    expect(html).toContain("<em><strong>Co-founder</strong></em>");
    expect(html).toContain("<em><strong>CTO</strong></em>");
  });
});
