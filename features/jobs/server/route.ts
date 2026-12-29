import Elysia, { t } from "elysia";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { ServiceError, toErrorResponse } from "@/lib/service-error";
import {
  listAccessibleWorkspaces,
  requireOrgMember,
  requireWorkspaceAccess,
} from "@/features/organization/lib/org-access";
import { loadCompanyScope } from "@/features/organization/server/scope";
import { parsePageParams } from "@/lib/pagination";
import { parseJobFilters, parseJobSort } from "@/features/jobs/lib/job-filters";
import { PUBLIC_JOB_SELECT, toPublicJob } from "@/features/jobs/lib/public-job";
import { JOB_PRIORITIES, JOB_STATUSES } from "@/features/jobs/lib/stages";
import {
  listJobDepartments,
  loadJobBoard,
  searchJobs,
} from "@/features/jobs/server/job-queries";
import {
  createJob,
  deleteJob,
  updateJob,
  updateJobs,
} from "@/features/jobs/server/job-service";
import {
  getJobStages,
  getJobStagesWithCounts,
  saveJobStages,
} from "@/features/jobs/server/job-stages";
import {
  deleteJobView,
  listJobViews,
  saveJobView,
} from "@/features/jobs/server/job-views";
import { canManageOrganization } from "@/features/organization/lib/permissions";

const EMPLOYMENT_TYPES = [
  "full_time",
  "part_time",
  "contract",
  "internship",
] as const;
const WORKPLACE_TYPES = ["remote", "hybrid", "on_site"] as const;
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
    },
  },
  requirements: { orderBy: { sortOrder: "asc" as const } },
} as const;

const jobCompanyInclude = {
  ...jobPublicInclude,
  stage: { select: { id: true, name: true, category: true } },
  recruiter: { select: { id: true, name: true, avatar: true } },
  hiringManager: { select: { id: true, name: true, avatar: true } },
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

const placementBody = {
  status: t.Optional(t.Union(JOB_STATUSES.map((v) => t.Literal(v)))),
  stageId: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
  priority: t.Optional(t.Union(JOB_PRIORITIES.map((v) => t.Literal(v)))),
  recruiterId: t.Optional(t.Nullable(t.String({ minLength: 1, maxLength: 64 }))),
  hiringManagerId: t.Optional(
    t.Nullable(t.String({ minLength: 1, maxLength: 64 })),
  ),
};

/** Stages are company settings, so only owners and admins get past this. */
async function loadStageAdmin(request: Request, orgSlug: string) {
  const scope = await loadCompanyScope(request, orgSlug);
  if (!canManageOrganization(scope.role)) throw new ServiceError(403, "Forbidden");
  return scope.organizationId;
}

function loadCompanyJob(id: string) {
  return prisma.job.findUniqueOrThrow({
    where: { id },
    include: jobCompanyInclude,
  });
}

export const jobs = new Elysia({ prefix: "/jobs" })
  .onError(({ error, set }) => {
    const refusal = toErrorResponse(error);
    if (!refusal) return;
    set.status = refusal.status;
    return refusal.body;
  })

  // Public: get published job by slug
  .get("/public/:slug", async (ctx) => {
    const job = await prisma.job.findUnique({
      where: { slug: ctx.params.slug },
      select: {
        ...PUBLIC_JOB_SELECT,
        workspace: { select: { customJobFields: true } },
      },
    });

    if (!job || (job.status !== "published" && job.status !== "paused")) {
      ctx.set.status = 404;
      return { error: "Job not found" };
    }

    return toPublicJob(job);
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

    const requestedWorkspaceId = ctx.query.workspace;
    let workspaceIdFilter: string | { in: string[] } | undefined;

    if (requestedWorkspaceId) {
      const access = await requireWorkspaceAccess(
        org.id,
        requestedWorkspaceId,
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

  // Company: jobs page by page, with filters, sorting and a count per stage
  .get("/org/:orgSlug/search", async (ctx) => {
    const filters = parseJobFilters(ctx.query);
    const scope = await loadCompanyScope(
      ctx.request,
      ctx.params.orgSlug,
      filters.workspace,
    );
    return searchJobs({
      ...scope,
      ...parseJobSort(ctx.query),
      ...parsePageParams(ctx.query),
      filters,
    });
  })

  // Company: the same jobs grouped into board columns
  .get("/org/:orgSlug/board", async (ctx) => {
    const filters = parseJobFilters(ctx.query);
    const scope = await loadCompanyScope(
      ctx.request,
      ctx.params.orgSlug,
      filters.workspace,
    );
    const perStage = Number.parseInt(ctx.query.perStage ?? "", 10);
    return loadJobBoard({
      ...scope,
      filters,
      perStage: Math.min(Math.max(perStage || 50, 1), 500),
    });
  })

  // Company: choices for filters and job forms
  .get("/org/:orgSlug/options", async (ctx) => {
    const scope = await loadCompanyScope(ctx.request, ctx.params.orgSlug);
    const [stages, departments] = await Promise.all([
      getJobStages(scope.organizationId),
      listJobDepartments(scope.organizationId, scope.workspaceIds),
    ]);
    return { stages, departments };
  })

  // Company settings: board stages in order, with how many jobs each one holds
  .get("/org/:orgSlug/stages", async (ctx) => {
    const organizationId = await loadStageAdmin(ctx.request, ctx.params.orgSlug);
    return { stages: await getJobStagesWithCounts(organizationId) };
  })

  .put(
    "/org/:orgSlug/stages",
    async (ctx) => {
      const organizationId = await loadStageAdmin(ctx.request, ctx.params.orgSlug);
      await saveJobStages({ organizationId, ...ctx.body });
      return { stages: await getJobStagesWithCounts(organizationId) };
    },
    {
      body: t.Object({
        stages: t.Array(
          t.Object({
            id: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
            name: t.String({ maxLength: 40 }),
            category: t.String({ maxLength: 20 }),
            jobLimit: t.Nullable(t.Integer({ minimum: 1, maximum: 999 })),
          }),
          { maxItems: 50 },
        ),
        removed: t.Array(
          t.Object({
            id: t.String({ minLength: 1, maxLength: 64 }),
            moveTo: t.Optional(t.Nullable(t.String({ maxLength: 64 }))),
          }),
          { maxItems: 50 },
        ),
      }),
    },
  )

  // Company: the viewer's own saved views of the jobs page
  .get("/org/:orgSlug/views", async (ctx) => {
    const scope = await loadCompanyScope(ctx.request, ctx.params.orgSlug);
    return { views: await listJobViews(scope) };
  })

  .post(
    "/org/:orgSlug/views",
    async (ctx) => {
      const scope = await loadCompanyScope(ctx.request, ctx.params.orgSlug);
      await saveJobView(scope, ctx.body);
      return { views: await listJobViews(scope) };
    },
    {
      body: t.Object({
        name: t.String({ minLength: 1, maxLength: 60 }),
        query: t.String({ maxLength: 4000 }),
      }),
    },
  )

  .delete("/org/:orgSlug/views/:viewId", async (ctx) => {
    const scope = await loadCompanyScope(ctx.request, ctx.params.orgSlug);
    await deleteJobView(scope, ctx.params.viewId);
    return { views: await listJobViews(scope) };
  })

  // Company: one change for many jobs
  .post(
    "/org/:orgSlug/bulk",
    async (ctx) => {
      const scope = await loadCompanyScope(ctx.request, ctx.params.orgSlug);
      return updateJobs({
        organizationId: scope.organizationId,
        workspaceIds: scope.workspaceIds,
        actorId: scope.userId,
        jobIds: ctx.body.jobIds,
        changes: ctx.body.changes,
      });
    },
    {
      body: t.Object({
        jobIds: t.Array(t.String({ maxLength: 64 }), { minItems: 1, maxItems: 100 }),
        changes: t.Object(placementBody, { minProperties: 1 }),
      }),
    },
  )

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
      job.workspaceId,
      session.userId,
    );
    if (!workspaceAccess) {
      ctx.set.status = 403;
      return { error: "Forbidden" };
    }

    const stages = await prisma.application.groupBy({
      by: ["stage"],
      where: { jobId: job.id },
      _count: { _all: true },
    });
    return {
      ...job,
      applicantStages: stages.map((row) => ({
        stage: row.stage,
        count: row._count._all,
      })),
    };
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
        select: { id: true, slug: true },
      });
      if (!org) {
        ctx.set.status = 404;
        return { error: "Organization not found" };
      }

      const { workspaceId, ...job } = ctx.body;
      const id = await createJob({
        organization: org,
        workspaceId,
        actorId: session.userId,
        job,
      });
      return loadCompanyJob(id);
    },
    {
      body: t.Object({
        workspaceId: t.String({ minLength: 1, maxLength: 64 }),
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
        ...placementBody,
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

      await updateJob({
        jobId: ctx.params.id,
        actorId: session.userId,
        changes: ctx.body,
      });
      return loadCompanyJob(ctx.params.id);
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
        ...placementBody,
        afterId: t.Optional(t.Nullable(t.String({ maxLength: 64 }))),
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

    await deleteJob({ jobId: ctx.params.id, actorId: session.userId });
    return { ok: true };
  });
