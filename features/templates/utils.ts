import { approximateDateMs, isOngoing } from "@/lib/portfolio-date";

export {
  approximateDateMs,
  formatPortfolioDate as formatDate,
  formatPortfolioDateRange as formatDateRange,
  formatTenure,
  isOngoing,
} from "@/lib/portfolio-date";

function experienceSortTime(date: string | null, fallback: number): number {
  if (!date) return fallback;
  const parsed = new Date(date).getTime();
  return Number.isNaN(parsed) ? fallback : parsed;
}

/**
 * Newest → oldest: ongoing roles first, then by end date, then start date.
 * A role with no end date that isn't marked ongoing is placed by its start.
 */
export function sortExperiencesNewestFirst<
  T extends {
    startDate: string | null;
    endDate: string | null;
    startDatePrecision?: string | null;
    endDatePrecision?: string | null;
  },
>(experiences: T[]): T[] {
  const now = Date.now();
  const endTime = (exp: T) => {
    if (exp.endDate) return experienceSortTime(exp.endDate, 0);
    if (isOngoing(exp.startDate, exp.endDate, exp.startDatePrecision, exp.endDatePrecision)) {
      return now;
    }
    return experienceSortTime(exp.startDate, 0);
  };
  return [...experiences].sort((a, b) => {
    const endDiff = endTime(b) - endTime(a);
    if (endDiff !== 0) return endDiff;
    return (
      experienceSortTime(b.startDate, 0) - experienceSortTime(a.startDate, 0)
    );
  });
}

export function groupSkillsByCategory(
  skills: Array<{ name: string; category: string }>
): Record<string, string[]> {
  return skills.reduce(
    (acc, skill) => {
      const cat = skill.category || "general";
      if (!acc[cat]) acc[cat] = [];
      acc[cat].push(skill.name);
      return acc;
    },
    {} as Record<string, string[]>
  );
}

export function getPlatformIcon(platform: string): string {
  const icons: Record<string, string> = {
    github: "GitHub",
    linkedin: "LinkedIn",
    leetcode: "LeetCode",
    devto: "Dev.to",
    hashnode: "Hashnode",
    stackoverflow: "Stack Overflow",
    codeforces: "Codeforces",
    twitter: "Twitter",
    dribbble: "Dribbble",
    medium: "Medium",
    website: "Website",
  };
  return icons[platform.toLowerCase()] ?? platform;
}
