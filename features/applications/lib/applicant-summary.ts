import type { ApplicationSnapshotData } from "@/features/applications/lib/types";
import { withLinkedIn } from "@/features/applications/lib/linkedin-snapshot";
import { siteLeadsSnapshot } from "@/features/connected-portfolio/lib/primary";
import { estimateRangeMs } from "@/lib/portfolio-date";

/**
 * Sum of dated experience ranges in whole years (concurrent roles can overlap).
 * Year-only and month-only dates count as the middle of that year or month. A
 * role with no end date counts only when it is marked ongoing.
 */
export function yearsFromRanges(
  experiences: ApplicationSnapshotData["experiences"],
): number | null {
  let totalMs = 0;
  let counted = false;
  const now = Date.now();

  for (const exp of experiences) {
    const rangeMs = estimateRangeMs(
      exp.startDate,
      exp.endDate,
      exp.startDatePrecision,
      exp.endDatePrecision,
      now,
    );
    if (rangeMs == null) continue;
    totalMs += rangeMs;
    counted = true;
  }

  if (!counted) return null;
  return Math.max(0, Math.round(totalMs / (365.25 * 24 * 60 * 60 * 1000)));
}

export function summarizeSnapshot(raw: ApplicationSnapshotData | null | undefined) {
  // Years, roles and skills include the LinkedIn import when the user connected it.
  const data = withLinkedIn(raw);
  if (!data) {
    return {
      name: "Candidate",
      headline: null as string | null,
      avatarUrl: null as string | null,
      location: null as string | null,
      slug: null as string | null,
      /** The candidate's connected site led their profile when they applied. */
      sitePrimary: false,
      yearsExperience: null as number | null,
      recentRoles: [] as string[],
      skills: [] as string[],
      projectHighlights: [] as string[],
      educationHighlights: [] as string[],
    };
  }

  const recentRoles = data.experiences.slice(0, 3).map((e) =>
    [e.role, e.company].filter(Boolean).join(" · "),
  );

  return {
    name: data.profile.title?.trim() || "Candidate",
    headline: data.profile.headline?.trim() || null,
    avatarUrl: data.profile.avatarUrl,
    location: data.profile.location,
    slug: data.profile.slug?.trim() || null,
    sitePrimary: siteLeadsSnapshot(data.connectedPortfolio),
    yearsExperience: yearsFromRanges(data.experiences),
    recentRoles,
    skills: data.skills.slice(0, 8).map((s) => s.name),
    projectHighlights: data.projects.slice(0, 3).map((p) => p.title),
    educationHighlights: data.educations
      .slice(0, 2)
      .map((e) => [e.degree, e.institution].filter(Boolean).join(" · ")),
  };
}
