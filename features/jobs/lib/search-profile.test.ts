import { describe, expect, test } from "bun:test";
import {
  heuristicSearchProfile,
  normalizeSearchTerms,
  sanitizeExtractedProfile,
} from "@/features/jobs/lib/search-profile";

describe("normalizeSearchTerms", () => {
  test("splits parenthetical, slash, comma, and 'or' lists into atomic terms", () => {
    const terms = normalizeSearchTerms([
      "Heavy backend systems depth (Python, Go, Node, or Java)",
      "Containerization (Docker/Kubernetes)",
      "Cloud platforms (AWS/GCP/Azure)",
      "MLOps and CI/CD pipelines",
    ]);

    expect(terms).toContain("Python");
    expect(terms).toContain("Go");
    expect(terms).toContain("Node");
    expect(terms).toContain("Java");
    expect(terms).toContain("Docker");
    expect(terms).toContain("Kubernetes");
    expect(terms).toContain("AWS");
    expect(terms).toContain("GCP");
    expect(terms).toContain("Azure");
    expect(terms).toContain("MLOps");
    expect(terms).toContain("CI/CD");
  });

  test("strips duration prefixes and drops long unmatchable prose sentences", () => {
    const terms = normalizeSearchTerms([
      "6+ years engineering experience",
      "1+ year shipping production LLMs, RAG, and agentic workflows",
      "Translating business problems into architecture",
      "End-to-end solution ownership",
    ]);

    expect(terms).toContain("LLMs");
    expect(terms).toContain("RAG");
    expect(terms).toContain("agentic workflows");
    expect(terms).not.toContain("6+ years engineering experience");
    expect(terms).not.toContain("Translating business problems into architecture");
  });
});

describe("sanitizeExtractedProfile", () => {
  test("merges explicit job requirements and normalizes prose mustHaves", () => {
    const profile = sanitizeExtractedProfile(
      {
        roleFamily: "engineering",
        confidence: 0.9,
        seniority: "senior",
        minYears: 8,
        location: "Pune",
        mustHaves: [
          "AI infrastructure design",
          "tool and framework selection",
          "scalable systems",
        ],
        niceToHaves: [],
        domains: ["AI", "infrastructure"],
        responsibilities: ["Define technical strategy with CPTO"],
        digest: "Senior AI platform architect.",
        gates: { github: true, leetcode: true, medium: false, liveUrl: true },
      },
      "hash-v2",
      {
        title: "DEMO AI Platform Architect",
        description: "AI Platform Architect, Pune hybrid, reports to the CPTO",
        requirements: [
          { type: "required", label: "AI/ML platform architecture" },
          { type: "required", label: "Containerization (Docker/Kubernetes)" },
          { type: "required", label: "MLOps and CI/CD pipelines" },
          { type: "preferred", label: "Python and relevant ML frameworks" },
        ],
      },
    );

    expect(profile.mustHaves).toContain("Docker");
    expect(profile.mustHaves).toContain("Kubernetes");
    expect(profile.mustHaves).toContain("MLOps");
    expect(profile.mustHaves).toContain("CI/CD");
    expect(profile.niceToHaves).toContain("Python");
    expect(profile.mustHaves).not.toContain("tool and framework selection");
  });

  test("heuristicSearchProfile also carries structured requirements", () => {
    const profile = heuristicSearchProfile(
      {
        title: "Forward Deployed AI Engineer",
        description: "Build production LLMs and RAG.",
        requirements: [
          { type: "required", label: "Python" },
          { type: "required", label: "RAG" },
          { type: "preferred", label: "Go" },
        ],
      },
      "hash-fallback",
    );

    expect(profile.mustHaves).toEqual(["Python", "RAG"]);
    expect(profile.niceToHaves).toEqual(["Go"]);
  });
});
