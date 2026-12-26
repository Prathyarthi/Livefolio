/**
 * Everything an anonymous visitor may read about a job. This is an allowlist:
 * internal hiring fields (owner, priority, stage, ranking profile) stay private
 * unless they are added here on purpose.
 */
export const PUBLIC_JOB_SELECT = {
  id: true,
  title: true,
  slug: true,
  description: true,
  department: true,
  employmentType: true,
  location: true,
  workplaceType: true,
  experienceMin: true,
  experienceMax: true,
  salaryMin: true,
  salaryMax: true,
  salaryCurrency: true,
  customFields: true,
  screeningQuestions: true,
  responsibilities: true,
  qualifications: true,
  benefits: true,
  applicationDeadline: true,
  status: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
  organization: {
    select: {
      id: true,
      name: true,
      slug: true,
      logoUrl: true,
      bannerUrl: true,
      brandColor: true,
      description: true,
      websiteUrl: true,
      location: true,
      verified: true,
    },
  },
  requirements: { orderBy: { sortOrder: "asc" } },
} as const;
