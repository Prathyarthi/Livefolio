import type { Prisma } from "@/db/generated/prisma/client";
import Elysia, { t } from "elysia";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { createUniqueJobPublicId } from "@/features/jobs/lib/slug-server";
import {
  listAccessibleWorkspaces,
  requireOrgMember,
  requireWorkspaceAccess,
  requireWorkspaceJobManager,
} from "@/features/organization/lib/org-access";
import {
  OrgPlanLimitError,
  isOrgPlanLimitError,
  orgPlanTier,
  withOrganizationLock,
} from "@/lib/org-entitlements";
import { openJobBlockReason } from "@/lib/hiring-plans";
import { refreshJobSearchProfile } from "@/features/jobs/lib/extract-search-profile";
import { deleteObjectQuiet, isR2Configured } from "@/lib/r2";
import {
  normalizeScreeningQuestionsForSave,
  parseScreeningQuestions,
} from "@/features/jobs/lib/screening-questions";
import { companyProfilePublishError } from "@/features/organization/lib/company-profile";
import { PUBLIC_JOB_SELECT } from "@/features/jobs/lib/public-job";

const OPEN_JOB_STATUSES = new Set(["published", "paused"]);

const COMPANY_PROFILE_SELECT = {
  name: true,
  description: true,
  websiteUrl: true,
  location: true,
  email: true,
  phone: true,
  address: true,
  industry: true,
  productsServices: true,
  socialLinks: true,
  slug: true,
} as const;

async function assertCompanyProfileForPublish(organizationId: string) {
  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: COMPANY_PROFILE_SELECT,
  });
  if (!org) {
    return {
      ok: false as const,
      status: 404 as const,
      body: { error: "Organization not found" },
    };
  }
  const error = companyProfilePublishError(org);
  if (error) {
    return {
      ok: false as const,
      status: 400 as const,
      body: {
        error,
        companyProfileIncomplete: true,
        settingsPath: `/company/${org.slug}/settings`,
      },
    };
  }
  return { ok: true as const };
}

async function assertCanOpenJob(
  organizationId: string,
  workspaceId: string,
  opts?: {
    excludeJobId?: string;
    client?: Prisma.TransactionClient | typeof prisma;
  },
) {
  const client = opts?.client ?? prisma;
  const org = await client.organization.findUnique({
    where: { id: organizationId },
    select: {
      id: true,
      slug: true,
      subscriptionStatus: true,
      subscriptionCancelAtPeriodEnd: true,
      subscriptionCurrentPeriodEnd: true,
      subscriptionPlan: true,
      subscriptionSeats: true,
    },
  });
  if (!org) {
    return {
      ok: false as const,
      status: 404 as const,
      body: { error: "Organization not found" },
    };
  }

  const openJobCount = await client.job.count({
    where: {
      organizationId,
      status: { in: ["published", "paused"] },
      ...(opts?.excludeJobId ? { id: { not: opts.excludeJobId } } : {}),
    },
  });
  const workspaceOpenJobCount = await client.job.count({
    where: {
      organizationId,
      workspaceId,
      status: { in: ["published", "paused"] },
      ...(opts?.excludeJobId ? { id: { not: opts.excludeJobId } } : {}),
    },
  });
  // Over-limit orgs (e.g. after a downgrade) keep their open jobs; only new openings are blocked.
  const blocked = openJobBlockReason(orgPlanTier(org), {
    orgOpen: openJobCount,
    workspaceOpen: workspaceOpenJobCount,
  });
  if (blocked) {
    throw new OrgPlanLimitError(blocked, org.slug);
  }
  return { ok: true as const };
}

const JOB_STATUSES = ["draft", "published", "paused", "closed"] as const;
const EMPLOYMENT_TYPES = [
  "full_time",
  "part_time",
  "contract",
  "internship",
] as const;
const WORKPLACE_TYPES = ["remote", "hybrid", "on_site"] as const;
const SENIORITY_LEVELS = [
  "intern",
  "entry",
  "junior",
  "mid",
  "senior",
  "staff",
  "lead",
  "principal",
  "director",
  "executive",
] as const;
const SALARY_PERIODS = ["year", "month", "hour"] as const;
const EDUCATION_LEVELS = [
  "none",
  "high_school",
  "associate",
  "bachelor",
  "master",
  "phd",
] as const;
const REQUIREMENT_TYPES = ["required", "preferred"] as const;
const REQUIREMENT_CATEGORIES = [
  "skill",
  "experience",
  "education",
  "other",
] as const;

const jobPublicInclude = {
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
  workspace: {
    select: {
      id: true,
      name: true,
      slug: true,
    },
  },
  requirements: { orderBy: { sortOrder: "asc" as const } },
} as const;

const jobCompanyInclude = {
  ...jobPublicInclude,
  _count: { select: { applications: true } },
  storedFiles: {
    where: { kind: "job_source" },
    select: {
      id: true,
      contentType: true,
      sizeBytes: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" as const },
    take: 1,
  },
} as const;

function optionalTrim(value?: string | null) {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toOptionalDate(value?: string | null) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

function toOptionalInt(value?: number | null) {
  if (value == null) return null;
  if (!Number.isFinite(value)) return null;
  return Math.trunc(value);
}

function parseScreeningQuestionsBody(value: unknown) {
  return normalizeScreeningQuestionsForSave(parseScreeningQuestions(value));
}

type RequirementInput = {
  type: string;
  category?: string;
  label: string;
  description?: string | null;
  sortOrder?: number;
};

async function replaceRequirements(
  jobId: string,
  requirements: RequirementInput[] | undefined,
) {
  if (requirements === undefined) return;

  await prisma.jobRequirement.deleteMany({ where: { jobId } });

  if (requirements.length === 0) return;

  await prisma.jobRequirement.createMany({
    data: requirements.map((r, index) => ({
      jobId,
      type: r.type,
      category: r.category ?? "skill",
      label: r.label.trim(),
      description: optionalTrim(r.description),
      sortOrder: r.sortOrder ?? index,
    })),
  });
}

export const jobs = new Elysia({ prefix: "/jobs" })
  // Public: get published job by slug
  .get("/public/:slug", async (ctx) => {
    const job = await prisma.job.findUnique({
      where: { slug: ctx.params.slug },
      select: PUBLIC_JOB_SELECT,
    });

    if (!job || (job.status !== "published" && job.status !== "paused")) {
      ctx.set.status = 404;
      return { error: "Job not found" };
    }

    return job;
  })

  // Company: list jobs for an organization (optionally one workspace)
  .get("/org/:orgSlug", async (ctx) => {
    const session = await getSession(ctx.request);
    if (!session) {
      ctx.set.status = 401;
      return { error: "Unauthorized" };
    }

    const org = await prisma.organization.findUnique({
      where: { slug: ctx.params.orgSlug },
      select: { id: true },
    });
    if (!org) {
      ctx.set.status = 404;
      return { error: "Organization not found" };
    }

    const membership = await requireOrgMember(org.id, session.userId);
    if (!membership) {
      ctx.set.status = 403;
      return { error: "Forbidden" };
    }

    const workspaceSlug = ctx.query.workspace;
    let workspaceIdFilter: string | { in: string[] } | undefined;

    if (workspaceSlug) {
      const access = await requireWorkspaceAccess(
        org.id,
        workspaceSlug,
        session.userId,
      );
      if (!access) {
        ctx.set.status = 404;
        return { error: "Workspace not found" };
      }
      workspaceIdFilter = access.workspace.id;
    } else {
      const workspaces = await listAccessibleWorkspaces(
        org.id,
        session.userId,
        membership.role,
      );
      if (workspaces.length === 0) return [];
      workspaceIdFilter = { in: workspaces.map((ws) => ws.id) };
    }

    const status = ctx.query.status;
    const jobsList = await prisma.job.findMany({
      where: {
        organizationId: org.id,
        workspaceId: workspaceIdFilter,
        ...(status ? { status } : {}),
      },
      include: jobCompanyInclude,
      orderBy: [{ updatedAt: "desc" }],
    });

    return jobsList;
  }, {
    query: t.Object({
      status: t.Optional(t.String()),
      workspace: t.Optional(t.String()),
    }),
  })

  // Company: get job by id (member)
  .get("/id/:id", async (ctx) => {
    const session = await getSession(ctx.request);
    if (!session) {
      ctx.set.status = 401;
      return { error: "Unauthorized" };
    }

    const job = await prisma.job.findUnique({
      where: { id: ctx.params.id },
      include: jobCompanyInclude,
    });
    if (!job) {
      ctx.set.status = 404;
      return { error: "Job not found" };
    }

    const membership = await requireOrgMember(
      job.organizationId,
      session.userId,
    );
    if (!membership) {
      ctx.set.status = 403;
      return { error: "Forbidden" };
    }

    const workspaceAccess = await requireWorkspaceAccess(
      job.organizationId,
      job.workspace.slug,
      session.userId,
    );
    if (!workspaceAccess) {
      ctx.set.status = 403;
      return { error: "Forbidden" };
    }

    return job;
  })

  // Company: create job
  .post(
    "/org/:orgSlug",
    async (ctx) => {
      const session = await getSession(ctx.request);
      if (!session) {
        ctx.set.status = 401;
        return { error: "Unauthorized" };
      }

      const org = await prisma.organization.findUnique({
        where: { slug: ctx.params.orgSlug },
        select: { id: true },
      });
      if (!org) {
        ctx.set.status = 404;
        return { error: "Organization not found" };
      }

      const workspaceSlug = ctx.body.workspaceSlug?.trim();
      if (!workspaceSlug) {
        ctx.set.status = 400;
        return { error: "Workspace is required" };
      }

      const access = await requireWorkspaceJobManager(
        org.id,
        workspaceSlug,
        session.userId,
      );
      if (!access) {
        ctx.set.status = 403;
        return { error: "Forbidden" };
      }

      const title = ctx.body.title.trim();
      if (!title) {
        ctx.set.status = 400;
        return { error: "Job title is required" };
      }

      // Opaque public id — not derived from title (titles collide across companies)
      const slug = await createUniqueJobPublicId();

      const resolvedStatus = (ctx.body.status ?? "draft") as
        | "draft"
        | "published"
        | "paused"
        | "closed";
      if (!(JOB_STATUSES as readonly string[]).includes(resolvedStatus)) {
        ctx.set.status = 400;
        return { error: "Invalid status" };
      }

      if (OPEN_JOB_STATUSES.has(resolvedStatus)) {
        const profile = await assertCompanyProfileForPublish(org.id);
        if (!profile.ok) {
          ctx.set.status = profile.status;
          return profile.body;
        }
      }

      const screeningQuestionsResult = parseScreeningQuestionsBody(
        ctx.body.screeningQuestions,
      );
      if (!screeningQuestionsResult.ok) {
        ctx.set.status = 400;
        return { error: screeningQuestionsResult.error };
      }

      const jobCreateData = {
          organizationId: org.id,
          workspaceId: access.workspace.id,
          createdById: session.userId,
          title,
          slug,
          description: ctx.body.description.trim(),
          department: optionalTrim(ctx.body.department),
          employmentType: optionalTrim(ctx.body.employmentType),
          location: optionalTrim(ctx.body.location),
          workplaceType: optionalTrim(ctx.body.workplaceType),
          experienceMin: toOptionalInt(ctx.body.experienceMin),
          experienceMax: toOptionalInt(ctx.body.experienceMax),
          salaryMin: toOptionalInt(ctx.body.salaryMin),
          salaryMax: toOptionalInt(ctx.body.salaryMax),
          salaryCurrency: optionalTrim(ctx.body.salaryCurrency) ?? "USD",
          responsibilities: optionalTrim(ctx.body.responsibilities),
          qualifications: optionalTrim(ctx.body.qualifications),
          benefits: optionalTrim(ctx.body.benefits),
          customFields: ctx.body.customFields ?? [],
          screeningQuestions: screeningQuestionsResult.questions,
          applicationDeadline: toOptionalDate(ctx.body.applicationDeadline),
          status: resolvedStatus,
          publishedAt: resolvedStatus === "published" ? new Date() : null,
      };

      let job;
      try {
        if (OPEN_JOB_STATUSES.has(resolvedStatus)) {
          job = await withOrganizationLock(org.id, async (tx) => {
            await assertCanOpenJob(org.id, access.workspace.id, { client: tx });
            return tx.job.create({
              data: jobCreateData,
              include: jobCompanyInclude,
            });
          });
        } else {
          job = await prisma.job.create({
            data: jobCreateData,
            include: jobCompanyInclude,
          });
        }
      } catch (error) {
        if (isOrgPlanLimitError(error)) {
          ctx.set.status = error.status;
          return error.toBody();
        }
        throw error;
      }

      await replaceRequirements(job.id, ctx.body.requirements);
      await refreshJobSearchProfile(job.id);

      return prisma.job.findUniqueOrThrow({
        where: { id: job.id },
        include: jobCompanyInclude,
      });
    },
    {
      body: t.Object({
        workspaceSlug: t.String({ minLength: 2, maxLength: 60 }),
        title: t.String({ minLength: 1, maxLength: 200 }),
        description: t.String({ minLength: 1, maxLength: 50000 }),
        department: t.Optional(t.Nullable(t.String({ maxLength: 120 }))),
        employmentType: t.Optional(
          t.Nullable(t.Union(EMPLOYMENT_TYPES.map((v) => t.Literal(v)))),
        ),
        location: t.Optional(t.Nullable(t.String({ maxLength: 200 }))),
        workplaceType: t.Optional(
          t.Nullable(t.Union(WORKPLACE_TYPES.map((v) => t.Literal(v)))),
        ),
        experienceMin: t.Optional(t.Nullable(t.Number())),
        experienceMax: t.Optional(t.Nullable(t.Number())),
        salaryMin: t.Optional(t.Nullable(t.Number())),
        salaryMax: t.Optional(t.Nullable(t.Number())),
        salaryCurrency: t.Optional(t.String({ maxLength: 8 })),
        responsibilities: t.Optional(t.Nullable(t.String({ maxLength: 20000 }))),
        qualifications: t.Optional(t.Nullable(t.String({ maxLength: 20000 }))),
        benefits: t.Optional(t.Nullable(t.String({ maxLength: 10000 }))),
        customFields: t.Optional(t.Any()),
        screeningQuestions: t.Optional(t.Any()),
        applicationDeadline: t.Optional(t.Nullable(t.String())),
        status: t.Optional(t.Union(JOB_STATUSES.map((v) => t.Literal(v)))),
        requirements: t.Optional(
          t.Array(
            t.Object({
              type: t.Union(REQUIREMENT_TYPES.map((v) => t.Literal(v))),
              category: t.Optional(
                t.Union(REQUIREMENT_CATEGORIES.map((v) => t.Literal(v))),
              ),
              label: t.String({ minLength: 1, maxLength: 200 }),
              description: t.Optional(t.Nullable(t.String({ maxLength: 1000 }))),
              sortOrder: t.Optional(t.Number()),
            }),
          ),
        ),
      }),
    },
  )

  // Company: update job
  .patch(
    "/id/:id",
    async (ctx) => {
      const session = await getSession(ctx.request);
      if (!session) {
        ctx.set.status = 401;
        return { error: "Unauthorized" };
      }

      const existing = await prisma.job.findUnique({
        where: { id: ctx.params.id },
        select: {
          id: true,
          organizationId: true,
          workspaceId: true,
          status: true,
          publishedAt: true,
          workspace: { select: { slug: true } },
        },
      });
      if (!existing) {
        ctx.set.status = 404;
        return { error: "Job not found" };
      }

      const membership = await requireWorkspaceJobManager(
        existing.organizationId,
        existing.workspace.slug,
        session.userId,
      );
      if (!membership) {
        ctx.set.status = 403;
        return { error: "Forbidden" };
      }

      const nextStatus = ctx.body.status;
      if (
        nextStatus &&
        !(JOB_STATUSES as readonly string[]).includes(nextStatus)
      ) {
        ctx.set.status = 400;
        return { error: "Invalid status" };
      }

      let publishedAt = existing.publishedAt;
      if (nextStatus === "published" && existing.status !== "published") {
        publishedAt = new Date();
      }

      const becomingOpen =
        nextStatus !== undefined &&
        OPEN_JOB_STATUSES.has(nextStatus) &&
        !OPEN_JOB_STATUSES.has(existing.status);

      const publishing =
        nextStatus === "published" && existing.status !== "published";
      if (publishing || becomingOpen) {
        const profile = await assertCompanyProfileForPublish(
          existing.organizationId,
        );
        if (!profile.ok) {
          ctx.set.status = profile.status;
          return profile.body;
        }
      }

      const screeningQuestionsUpdate =
        ctx.body.screeningQuestions !== undefined
          ? parseScreeningQuestionsBody(ctx.body.screeningQuestions)
          : null;
      if (screeningQuestionsUpdate && !screeningQuestionsUpdate.ok) {
        ctx.set.status = 400;
        return { error: screeningQuestionsUpdate.error };
      }

      const jobUpdateData = {
          ...(ctx.body.title !== undefined
            ? { title: ctx.body.title.trim() }
            : {}),
          ...(ctx.body.description !== undefined
            ? { description: ctx.body.description.trim() }
            : {}),
          ...(ctx.body.department !== undefined
            ? { department: optionalTrim(ctx.body.department) }
            : {}),
          ...(ctx.body.employmentType !== undefined
            ? { employmentType: optionalTrim(ctx.body.employmentType) }
            : {}),
          ...(ctx.body.location !== undefined
            ? { location: optionalTrim(ctx.body.location) }
            : {}),
          ...(ctx.body.workplaceType !== undefined
            ? { workplaceType: optionalTrim(ctx.body.workplaceType) }
            : {}),
          ...(ctx.body.experienceMin !== undefined
            ? { experienceMin: toOptionalInt(ctx.body.experienceMin) }
            : {}),
          ...(ctx.body.experienceMax !== undefined
            ? { experienceMax: toOptionalInt(ctx.body.experienceMax) }
            : {}),
          ...(ctx.body.salaryMin !== undefined
            ? { salaryMin: toOptionalInt(ctx.body.salaryMin) }
            : {}),
          ...(ctx.body.salaryMax !== undefined
            ? { salaryMax: toOptionalInt(ctx.body.salaryMax) }
            : {}),
          ...(ctx.body.salaryCurrency !== undefined
            ? {
                salaryCurrency:
                  optionalTrim(ctx.body.salaryCurrency) ?? "USD",
              }
            : {}),
          ...(ctx.body.responsibilities !== undefined
            ? { responsibilities: optionalTrim(ctx.body.responsibilities) }
            : {}),
          ...(ctx.body.qualifications !== undefined
            ? { qualifications: optionalTrim(ctx.body.qualifications) }
            : {}),
          ...(ctx.body.benefits !== undefined
            ? { benefits: optionalTrim(ctx.body.benefits) }
            : {}),
          ...(ctx.body.customFields !== undefined
            ? { customFields: ctx.body.customFields }
            : {}),
          ...(screeningQuestionsUpdate?.ok
            ? { screeningQuestions: screeningQuestionsUpdate.questions }
            : {}),
          ...(ctx.body.applicationDeadline !== undefined
            ? {
                applicationDeadline: toOptionalDate(
                  ctx.body.applicationDeadline,
                ),
              }
            : {}),
          ...(nextStatus !== undefined
            ? { status: nextStatus, publishedAt }
            : {}),
      };

      try {
        if (becomingOpen) {
          await withOrganizationLock(existing.organizationId, async (tx) => {
            await assertCanOpenJob(existing.organizationId, existing.workspaceId, {
              excludeJobId: existing.id,
              client: tx,
            });
            await tx.job.update({
              where: { id: existing.id },
              data: jobUpdateData,
            });
          });
        } else {
          await prisma.job.update({
            where: { id: existing.id },
            data: jobUpdateData,
          });
        }
      } catch (error) {
        if (isOrgPlanLimitError(error)) {
          ctx.set.status = error.status;
          return error.toBody();
        }
        throw error;
      }

      await replaceRequirements(existing.id, ctx.body.requirements);

      if (
        ctx.body.title !== undefined ||
        ctx.body.description !== undefined ||
        ctx.body.responsibilities !== undefined ||
        ctx.body.qualifications !== undefined ||
        ctx.body.location !== undefined ||
        ctx.body.experienceMin !== undefined ||
        ctx.body.department !== undefined
      ) {
        await refreshJobSearchProfile(existing.id);
      }

      return prisma.job.findUniqueOrThrow({
        where: { id: existing.id },
        include: jobCompanyInclude,
      });
    },
    {
      body: t.Object({
        title: t.Optional(t.String({ minLength: 1, maxLength: 200 })),
        description: t.Optional(t.String({ minLength: 1, maxLength: 50000 })),
        department: t.Optional(t.Nullable(t.String({ maxLength: 120 }))),
        employmentType: t.Optional(
          t.Nullable(t.Union(EMPLOYMENT_TYPES.map((v) => t.Literal(v)))),
        ),
        location: t.Optional(t.Nullable(t.String({ maxLength: 200 }))),
        workplaceType: t.Optional(
          t.Nullable(t.Union(WORKPLACE_TYPES.map((v) => t.Literal(v)))),
        ),
        experienceMin: t.Optional(t.Nullable(t.Number())),
        experienceMax: t.Optional(t.Nullable(t.Number())),
        salaryMin: t.Optional(t.Nullable(t.Number())),
        salaryMax: t.Optional(t.Nullable(t.Number())),
        salaryCurrency: t.Optional(t.Nullable(t.String({ maxLength: 8 }))),
        responsibilities: t.Optional(
          t.Nullable(t.String({ maxLength: 20000 })),
        ),
        qualifications: t.Optional(t.Nullable(t.String({ maxLength: 20000 }))),
        benefits: t.Optional(t.Nullable(t.String({ maxLength: 10000 }))),
        customFields: t.Optional(t.Any()),
        screeningQuestions: t.Optional(t.Any()),
        applicationDeadline: t.Optional(t.Nullable(t.String())),
        status: t.Optional(t.Union(JOB_STATUSES.map((v) => t.Literal(v)))),
        requirements: t.Optional(
          t.Array(
            t.Object({
              type: t.Union(REQUIREMENT_TYPES.map((v) => t.Literal(v))),
              category: t.Optional(
                t.Union(REQUIREMENT_CATEGORIES.map((v) => t.Literal(v))),
              ),
              label: t.String({ minLength: 1, maxLength: 200 }),
              description: t.Optional(
                t.Nullable(t.String({ maxLength: 1000 })),
              ),
              sortOrder: t.Optional(t.Number()),
            }),
          ),
        ),
      }),
    },
  )

  // Company: delete draft job
  .delete("/id/:id", async (ctx) => {
    const session = await getSession(ctx.request);
    if (!session) {
      ctx.set.status = 401;
      return { error: "Unauthorized" };
    }

    const existing = await prisma.job.findUnique({
      where: { id: ctx.params.id },
      select: {
        id: true,
        organizationId: true,
        status: true,
        workspace: { select: { slug: true } },
      },
    });
    if (!existing) {
      ctx.set.status = 404;
      return { error: "Job not found" };
    }

    const membership = await requireWorkspaceJobManager(
      existing.organizationId,
      existing.workspace.slug,
      session.userId,
    );
    if (!membership) {
      ctx.set.status = 403;
      return { error: "Forbidden" };
    }

    if (existing.status !== "draft") {
      ctx.set.status = 400;
      return { error: "Only draft jobs can be deleted. Close published jobs instead." };
    }

    const files = isR2Configured()
      ? await prisma.storedFile.findMany({
          where: { jobId: existing.id },
          select: { key: true },
        })
      : [];
    await prisma.job.delete({ where: { id: existing.id } });
    await Promise.all(files.map((file) => deleteObjectQuiet(file.key)));
    return { ok: true };
  });
