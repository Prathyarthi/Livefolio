export const RESUME_REVIEW_NONE = "none";
export const RESUME_REVIEW_PENDING = "pending";
export const RESUME_REVIEW_REVIEWED = "reviewed";

export type ResumeReviewStatus =
  | typeof RESUME_REVIEW_NONE
  | typeof RESUME_REVIEW_PENDING
  | typeof RESUME_REVIEW_REVIEWED;

/** Recruiter search must skip portfolios waiting on resume review. */
export const TALENT_SEARCH_RESUME_REVIEW_FILTER = {
  resumeReviewStatus: { not: RESUME_REVIEW_PENDING },
} as const;

export function isResumeSearchBlocked(status: string | null | undefined): boolean {
  return status === RESUME_REVIEW_PENDING;
}
