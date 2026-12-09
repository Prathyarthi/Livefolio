import { describe, expect, test } from "bun:test";
import {
  FREE_EMBEDDING_MODEL,
  PROD_EMBEDDING_MODEL,
  buildCandidateEmbeddingText,
  buildCandidateSkillsText,
  cosineSimilarity,
  resolveEmbeddingConfig,
} from "@/features/search/lib/embeddings";
import { matchedTerms, semanticFieldWeight } from "@/features/search/lib/rank-fields";
import { fitScore } from "@/features/search/lib/rank-signals";
import { emptySearchProfile } from "@/features/jobs/lib/search-profile";
import type { ApplicationSnapshotData } from "@/features/applications/lib/types";

function sampleSnapshot(): ApplicationSnapshotData {
  return {
    version: 1,
    capturedAt: "2026-12-01T00:00:00.000Z",
    profile: {
      title: "Ananya Kulkarni",
      headline: "Senior Go Backend Engineer | High-Scale Consumer APIs & AI Pipelines",
      summary: "Built real-time AI consumer photo and assistant apps in Golang.",
      avatarUrl: null,
      location: "Bengaluru",
      contactEmail: "ananya@private.example.com",
      websiteUrl: null,
      slug: "ananya",
    },
    experiences: [
      {
        company: "VayuApps AI",
        role: "Senior Backend Engineer",
        description: "Owned core Golang API platform for AI consumer photo and assistant apps.",
        startDate: "2024-01-01T00:00:00.000Z",
        endDate: null,
        location: "Bengaluru",
      },
    ],
    educations: [],
    skills: [{ name: "Go", category: "technical", level: null }],
    projects: [],
    articles: [],
    certifications: [],
    achievements: [],
    socialProfiles: [],
    linkedin: null,
    customSections: [],
  };
}

describe("resolveEmbeddingConfig", () => {
  test("uses free NVIDIA model in dev/test and OpenAI with ZDR in production", () => {
    const dev = resolveEmbeddingConfig({
      NODE_ENV: "development",
      OPENROUTER_API_KEY: "test-key",
    });
    expect(dev.model).toBe(FREE_EMBEDDING_MODEL);
    expect(dev.zdr).toBe(false);
    expect(dev.configured).toBe(true);

    const prod = resolveEmbeddingConfig({
      NODE_ENV: "production",
      OPENROUTER_API_KEY: "test-key",
    });
    expect(prod.model).toBe(PROD_EMBEDDING_MODEL);
    expect(prod.zdr).toBe(true);
    expect(prod.configured).toBe(true);
  });
});

describe("cosineSimilarity", () => {
  test("computes similarity and rejects mismatched vector dimensions", () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 5);
    expect(cosineSimilarity([1, 0], [1, 0, 0])).toBeNull();
  });
});

describe("buildCandidateEmbeddingText", () => {
  test("includes role/skills/experience and excludes contact email PII", () => {
    const text = buildCandidateEmbeddingText(sampleSnapshot());
    expect(text).toContain("Senior Go Backend Engineer");
    expect(text).toContain("Skills: Go");
    expect(text).not.toContain("ananya@private.example.com");
  });
});

describe("fitScore semantic domain fallback", () => {
  test("credits semantically close domain phrasing without rewarding unrelated profiles", () => {
    const profile = emptySearchProfile("h", {
      domains: ["AI consumer apps"],
    });
    const snap = sampleSnapshot();

    const literalReasons: string[] = [];
    const withoutSemantic = fitScore(snap, profile, literalReasons, null);

    const semanticReasons: string[] = [];
    const withSemantic = fitScore(snap, profile, semanticReasons, 0.55);

    const lowReasons: string[] = [];
    const withLowSemantic = fitScore(snap, profile, lowReasons, 0.15);

    expect(withSemantic).toBeGreaterThan(withoutSemantic);
    expect(semanticReasons).toContain("Domain: close to AI consumer apps");
    expect(withLowSemantic).toBe(withoutSemantic);
    expect(lowReasons).not.toContain("Domain: close to AI consumer apps");
  });
});

describe("semantic skill term matching", () => {
  test("gives partial credit to related skills when literal match misses", () => {
    expect(semanticFieldWeight(0.8)).toBe(1);
    expect(semanticFieldWeight(0.55)).toBeGreaterThan(0);
    expect(semanticFieldWeight(0.2)).toBe(0);

    const blobs = {
      skills: "amazon web services | terraform | kubernetes",
      work: "",
      experience: "",
      identity: "",
      all: "amazon web services terraform kubernetes",
    };

    const literalOnly = matchedTerms(blobs, ["AWS", "GCP"]);
    expect(literalOnly.hits).toEqual(["AWS"]); // synonym family covers AWS ↔ Amazon Web Services

    // Simulate a profile that only listed GCP while the job asked for AWS
    const gcpOnly = {
      skills: "gcp | kubernetes | docker",
      work: "",
      experience: "",
      identity: "",
      all: "gcp kubernetes docker",
    };
    const withoutVector = matchedTerms(gcpOnly, ["AWS"]);
    expect(withoutVector.hits).toEqual([]);

    const withVector = matchedTerms(gcpOnly, ["AWS"], { AWS: 0.58 });
    expect(withVector.hits).toEqual(["AWS"]);
    expect(withVector.semanticHits).toEqual(["AWS"]);
    expect(withVector.score).toBeGreaterThan(0);
  });

  test("buildCandidateSkillsText keeps skills and tech, not email", () => {
    const text = buildCandidateSkillsText(sampleSnapshot());
    expect(text).toContain("Go");
    expect(text).not.toContain("ananya@private.example.com");
  });
});
