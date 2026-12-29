import { describe, expect, it } from "bun:test";
import { normalizeParsedResume } from "@/lib/gemini";

describe("resume coercion keeps extra resume content", () => {
  it("keeps a custom section that only has a title", () => {
    const parsed = normalizeParsedResume({
      customSections: [
        { title: "Languages", items: [{ name: "French", level: "fluent" }] },
      ],
    });

    expect(parsed.customSections).toEqual([
      {
        sectionType: "languages",
        label: "Languages",
        items: [{ name: "French", level: "fluent" }],
      },
    ]);
  });

  it("moves leftover top-level fields into custom sections", () => {
    const parsed = normalizeParsedResume({
      name: "Ada",
      languages: ["French", "Hindi"],
      volunteerWork: [{ organization: "Local library", role: "Tutor" }],
    });

    expect(parsed.customSections).toEqual([
      {
        sectionType: "languages",
        label: "Languages",
        items: [{ title: "French" }, { title: "Hindi" }],
      },
      {
        sectionType: "volunteer_work",
        label: "Volunteer Work",
        items: [{ organization: "Local library", role: "Tutor" }],
      },
    ]);
  });

  it("does not import a non-object parser result as an empty profile", () => {
    expect(() => normalizeParsedResume("just text")).toThrow(
      "Resume parser returned an unreadable result",
    );
  });
});
