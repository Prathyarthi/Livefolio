import { isDeepStrictEqual } from "node:util";
import type { Prisma } from "@/db/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/notifications";
import { ServiceError, toErrorResponse } from "@/lib/service-error";
import {
  OrgPlanLimitError,
  orgPlanTier,
  withOrganizationLock,
} from "@/lib/org-entitlements";
import { openJobBlockReason } from "@/lib/hiring-plans";
import { deleteObjectQuiet, isR2Configured } from "@/lib/r2";
import { recordActivity, type WorkflowSource } from "@/features/activity/server/record";
import type { ActivityInput } from "@/features/activity/lib/types";
import { createUniqueJobPublicId } from "@/features/jobs/lib/slug-server";
import {
  checkJobFieldValues,
  missingJobFields,
  parseJobFieldDefs,
  type JobFieldDef,
} from "@/features/jobs/lib/job-fields";
import { refreshJobSearchProfile } from "@/features/jobs/lib/extract-search-profile";
import { OPEN_JOB_STATUSES, resolveStageChange } from "@/features/jobs/lib/stages";
import {
  normalizeScreeningQuestionsForSave,
  parseScreeningQuestions,
} from "@/features/jobs/lib/screening-questions";
import { getJobStages, jobRankInStage } from "@/features/jobs/server/job-stages";
import { requireWorkspaceJobManager } from "@/features/organization/lib/org-access";
import { companyProfilePublishError } from "@/features/organization/lib/company-profile";
import { jobPath, orgPath } from "@/features/organization/lib/paths";
import { usersWithWorkspaceAccess } from "@/features/organization/server/people";

/**
 * Every job write goes through this file. The API uses it today and automations
 * will later, so both get the same permission, profile and plan checks, and
 * both leave the same activity trail.
 */

type Tx = Prisma.TransactionClient;

export type JobRequirementInput = {
  type: string;
  category?: string;
  label: string;
  description?: string | null;
  sortOrder?: number;
};

export type JobFieldsInput = {
  title?: string;
  description?: string;
  department?: string | null;
  employmentType?: string | null;
  location?: string | null;
  workplaceType?: string | null;
  experienceMin?: number | null;
  experienceMax?: number | null;
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryCurrency?: string | null;
  responsibilities?: string | null;
  qualifications?: string | null;
  benefits?: string | null;
  customFields?: unknown;
  screeningQuestions?: unknown;
  applicationDeadline?: string | null;
};

export type JobPlacementInput = {
  status?: string;
  stageId?: string;
  priority?: string;
  recruiterId?: string | null;
  hiringManagerId?: string | null;
};

export type CreateJobInput = JobFieldsInput &
  JobPlacementInput & {
    title: string;
    description: string;
    requirements?: JobRequirementInput[];
  };

export type UpdateJobInput = JobFieldsInput &
  JobPlacementInput & {
    /** Card to sit under in the target column. Null puts the job at the top. */
    afterId?: string | null;
    requirements?: JobRequirementInput[];
  };

/** Fields the ranking profile is extracted from. */
const SEARCH_PROFILE_FIELDS = [
  "title",
  "description",
  "responsibilities",
  "qualifications",
  "location",
  "experienceMin",
  "department",
  "requirements",
] as const;

function optionalTrim(value: string | null) {
  return value?.trim() || null;
}

function optionalInt(value: number | null) {
  return value !== null && Number.isFinite(value) ? Math.trunc(value) : null;
}

function optionalDate(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Cleaned column values for the fields that were sent. Absent stays absent. */
function jobFieldData(input: JobFieldsInput) {
  const data: Partial<{
    title: string;
    description: string;
    department: string | null;
    employmentType: string | null;
    location: string | null;
    workplaceType: string | null;
    experienceMin: number | null;
    experienceMax: number | null;
    salaryMin: number | null;
    salaryMax: number | null;
    salaryCurrency: string;
    responsibilities: string | null;
    qualifications: string | null;
    benefits: string | null;
    customFields: Prisma.InputJsonValue;
    screeningQuestions: Prisma.InputJsonValue;
    applicationDeadline: Date | null;
  }> = {};

  if (input.title !== undefined) {
    data.title = input.title.trim();
    if (!data.title) throw new ServiceError(400, "Job title is required");
  }
  if (input.description !== undefined) {
    data.description = input.description.trim();
  }
  for (const key of [
    "department",
    "employmentType",
    "location",
    "workplaceType",
    "responsibilities",
    "qualifications",
    "benefits",
  ] as const) {
    const value = input[key];
    if (value !== undefined) data[key] = optionalTrim(value);
  }
  for (const key of [
    "experienceMin",
    "experienceMax",
    "salaryMin",
    "salaryMax",
  ] as const) {
    const value = input[key];
    if (value !== undefined) data[key] = optionalInt(value);
  }
  if (input.salaryCurrency !== undefined) {
    data.salaryCurrency = optionalTrim(input.salaryCurrency) ?? "USD";
  }
  if (input.screeningQuestions !== undefined) {
    const result = normalizeScreeningQuestionsForSave(
      parseScreeningQuestions(input.screeningQuestions),
    );
    if (!result.ok) throw new ServiceError(400, result.error);
    data.screeningQuestions = result.questions as Prisma.InputJsonValue;
  }
  if (input.applicationDeadline !== undefined) {
    data.applicationDeadline = optionalDate(input.applicationDeadline);
  }
  return data;
}

function checkedCustomFields(defs: JobFieldDef[], next: unknown, previous?: unknown) {
  const result = checkJobFieldValues(defs, next, previous);
  if (!result.ok) throw new ServiceError(400, result.error);
  return result.values;
}

function assertRequiredFields(missing: string[], action: string) {
  if (missing.length === 0) return;
  const names = new Intl.ListFormat("en").format(missing);
  throw new ServiceError(400, `Fill in ${names} before ${action} this job.`);
}

function requirementData(requirements: JobRequirementInput[]) {
  return requirements.map((item, index) => ({
    type: item.type,
    category: item.category ?? "skill",
    label: item.label.trim(),
    description: optionalTrim(item.description ?? null),
    sortOrder: item.sortOrder ?? index,
  }));
}

async function assertCompanyProfileForPublish(tx: Tx, organizationId: string) {
  const org = await tx.organization.findUnique({
    where: { id: organizationId },
    select: {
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
    },
  });
  if (!org) throw new ServiceError(404, "Organization not found");
  const error = companyProfilePublishError(org);
  if (error) {
    throw new ServiceError(400, error, {
      companyProfileIncomplete: true,
      settingsPath: orgPath(org.slug, "settings"),
    });
  }
}

/** A workflow that asked for approval gets its answer before the job goes public. */
async function assertNoPendingApproval(tx: Tx, jobId: string) {
  const waiting = await tx.workflowApproval.findFirst({
    where: { jobId, status: "pending", run: { applicationId: null } },
    select: { approver: { select: { name: true } } },
  });
  if (!waiting) return;
  const who = waiting.approver ? `${waiting.approver.name}'s approval` : "an approval";
  throw new ServiceError(409, `This job is waiting for ${who} before it can go live.`);
}

/** Call while holding the organization lock, or two openings can both pass. */
async function assertCanOpenJob(
  tx: Tx,
  organizationId: string,
  workspaceId: string,
  excludeJobId?: string,
) {
  const org = await tx.organization.findUnique({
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
  if (!org) throw new ServiceError(404, "Organization not found");

  const open = {
    organizationId,
    status: { in: [...OPEN_JOB_STATUSES] },
    ...(excludeJobId ? { id: { not: excludeJobId } } : {}),
  };
  const orgOpen = await tx.job.count({ where: open });
  const workspaceOpen = await tx.job.count({ where: { ...open, workspaceId } });
  // Over-limit orgs (e.g. after a downgrade) keep their open jobs; only new openings are blocked.
  const blocked = openJobBlockReason(orgPlanTier(org), { orgOpen, workspaceOpen });
  if (blocked) throw new OrgPlanLimitError(blocked, org.slug);
}

/** Names of the people being assigned, after checking they can open the job. */
async function resolveAssignees(
  organizationId: string,
  workspaceId: string,
  ids: Array<string | null | undefined>,
) {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const people = await usersWithWorkspaceAccess(organizationId, workspaceId, wanted);
  if (people.size !== wanted.length) {
    throw new ServiceError(400, "That person does not have access to this workspace");
  }
  return people;
}

function notifyAssignees(input: {
  actorId: string | null;
  orgSlug: string;
  jobId: string;
  title: string;
  recruiterId?: string | null;
  hiringManagerId?: string | null;
}) {
  const roles = [
    [input.recruiterId, "recruiter"],
    [input.hiringManagerId, "hiring manager"],
  ] as const;
  for (const [userId, role] of roles) {
    if (!userId || userId === input.actorId) continue;
    void notify({
      userId,
      type: "job.assigned",
      title: `You're the ${role} for ${input.title}`,
      href: jobPath(input.orgSlug, input.jobId),
      metadata: { jobId: input.jobId },
    });
  }
}

export async function createJob(input: {
  organization: { id: string; slug: string };
  workspaceId: string;
  actorId: string;
  job: CreateJobInput;
}): Promise<string> {
  const { organization, workspaceId, actorId, job } = input;
  const access = await requireWorkspaceJobManager(
    organization.id,
    workspaceId,
    actorId,
  );
  if (!access) throw new ServiceError(403, "Forbidden");

  const fields = jobFieldData(job);
  const fieldDefs = parseJobFieldDefs(access.workspace.customJobFields);
  fields.customFields = checkedCustomFields(fieldDefs, job.customFields);
  const stages = await getJobStages(organization.id);
  const target = resolveStageChange({
    stages,
    currentStageId: null,
    currentStatus: "draft",
    requestedStageId: job.stageId,
    requestedStatus: job.status,
  });
  if (!target.ok) throw new ServiceError(400, target.error);
  if (target.status === "published") {
    assertRequiredFields(missingJobFields(fieldDefs, fields.customFields), "publishing");
  }

  const people = await resolveAssignees(organization.id, workspaceId, [
    job.recruiterId,
    job.hiringManagerId,
  ]);
  const opens = OPEN_JOB_STATUSES.has(target.status);
  // Opaque public id — not derived from title (titles collide across companies)
  const slug = await createUniqueJobPublicId();

  const write = async (tx: Tx) => {
    if (opens) {
      await assertCompanyProfileForPublish(tx, organization.id);
      await assertCanOpenJob(tx, organization.id, workspaceId);
    }
    const created = await tx.job.create({
      data: {
        ...fields,
        title: fields.title!,
        description: fields.description!,
        organizationId: organization.id,
        workspaceId,
        createdById: actorId,
        slug,
        status: target.status,
        publishedAt: target.status === "published" ? new Date() : null,
        stageId: target.stage?.id ?? null,
        boardRank: target.stage
          ? await jobRankInStage(tx, { stageId: target.stage.id, jobId: null })
          : 0,
        priority: job.priority ?? "none",
        recruiterId: job.recruiterId ?? null,
        hiringManagerId: job.hiringManagerId ?? null,
        requirements: { create: requirementData(job.requirements ?? []) },
      },
      select: { id: true, title: true },
    });
    const events: ActivityInput[] = [
      {
        type: "job.created",
        payload: { title: created.title, stage: target.stage?.name ?? null },
      },
    ];
    for (const [id, role] of [
      [job.recruiterId, "recruiter"],
      [job.hiringManagerId, "hiring_manager"],
    ] as const) {
      if (!id) continue;
      events.push({
        type: "job.assigned",
        payload: { role, from: null, to: people.get(id) ?? null },
      });
    }
    await recordActivity(
      tx,
      {
        organizationId: organization.id,
        workspaceId,
        jobId: created.id,
        entityType: "job",
        entityId: created.id,
        actorId,
      },
      events,
    );
    return created;
  };

  const created = opens
    ? await withOrganizationLock(organization.id, write)
    : await prisma.$transaction(write);

  notifyAssignees({
    actorId,
    orgSlug: organization.slug,
    jobId: created.id,
    title: created.title,
    recruiterId: job.recruiterId,
    hiringManagerId: job.hiringManagerId,
  });
  await refreshJobSearchProfile(created.id);
  return created.id;
}

export async function updateJob(input: {
  jobId: string;
  actorId: string;
  changes: UpdateJobInput;
  /** Set when a workflow makes the change on behalf of `actorId`. */
  workflow?: WorkflowSource;
}): Promise<void> {
  const { jobId, actorId, changes, workflow } = input;
  const seen = await prisma.job.findUnique({
    where: { id: jobId },
    select: {
      organizationId: true,
      workspaceId: true,
      status: true,
      stageId: true,
    },
  });
  if (!seen) throw new ServiceError(404, "Job not found");
  const { organizationId, workspaceId } = seen;
  const access = await requireWorkspaceJobManager(organizationId, workspaceId, actorId);
  if (!access) throw new ServiceError(403, "Forbidden");

  const fields = jobFieldData(changes);
  const stages = await getJobStages(organizationId);
  const resolve = (job: { stageId: string | null; status: string }) => {
    const result = resolveStageChange({
      stages,
      currentStageId: job.stageId,
      currentStatus: job.status,
      requestedStageId: changes.stageId,
      requestedStatus: changes.status,
    });
    if (!result.ok) throw new ServiceError(400, result.error);
    return result;
  };
  const people = await resolveAssignees(organizationId, workspaceId, [
    changes.recruiterId,
    changes.hiringManagerId,
  ]);
  const holdsOrgLock =
    OPEN_JOB_STATUSES.has(resolve(seen).status) && !OPEN_JOB_STATUSES.has(seen.status);

  const write = async (tx: Tx) => {
    // Wait for any other edit of this job, then decide from what it left behind.
    await tx.$queryRaw`SELECT 1 FROM "jobs" WHERE "id" = ${jobId} FOR UPDATE`;
    const job = await tx.job.findUnique({
      where: { id: jobId },
      include: {
        organization: { select: { slug: true } },
        workspace: { select: { customJobFields: true } },
        recruiter: { select: { name: true } },
        hiringManager: { select: { name: true } },
        requirements: { orderBy: { sortOrder: "asc" } },
      },
    });
    if (!job) throw new ServiceError(404, "Job not found");

    const target = resolve(job);
    const opens =
      OPEN_JOB_STATUSES.has(target.status) && !OPEN_JOB_STATUSES.has(job.status);
    const publishes = target.status === "published" && job.status !== "published";
    if (opens && !holdsOrgLock) {
      throw new ServiceError(409, "This job was just changed by someone else. Try again.");
    }
    const fieldDefs = parseJobFieldDefs(job.workspace.customJobFields);
    if (changes.customFields !== undefined) {
      fields.customFields = checkedCustomFields(
        fieldDefs,
        changes.customFields,
        job.customFields,
      );
    }
    if (target.status === "published") {
      const missing = missingJobFields(fieldDefs, fields.customFields ?? job.customFields);
      // A live job may predate a required field, so only emptying one is refused.
      const before = publishes ? [] : missingJobFields(fieldDefs, job.customFields);
      assertRequiredFields(
        missing.filter((label) => !before.includes(label)),
        publishes ? "publishing" : "saving",
      );
    }
    if (publishes) await assertNoPendingApproval(tx, jobId);
    if (opens || publishes) await assertCompanyProfileForPublish(tx, organizationId);
    if (opens) await assertCanOpenJob(tx, organizationId, workspaceId, jobId);

    const events: ActivityInput[] = [];
    const data: Prisma.JobUncheckedUpdateInput = { ...fields };

    const stageMoved = (target.stage?.id ?? null) !== job.stageId;
    if (target.status !== job.status) {
      data.status = target.status;
      if (publishes) data.publishedAt = new Date();
    }
    if (stageMoved) data.stageId = target.stage?.id ?? null;
    if (target.stage && (stageMoved || changes.afterId !== undefined)) {
      data.boardRank = await jobRankInStage(tx, {
        stageId: target.stage.id,
        jobId,
        afterId: changes.afterId,
      });
    }
    if (stageMoved || target.status !== job.status) {
      const from = stages.find((stage) => stage.id === job.stageId);
      events.push({
        type: "job.stage_changed",
        payload: {
          from: { name: from?.name ?? null, status: job.status },
          to: { name: target.stage?.name ?? null, status: target.status },
        },
      });
    }

    if (changes.priority !== undefined && changes.priority !== job.priority) {
      data.priority = changes.priority;
      events.push({
        type: "job.priority_changed",
        payload: { from: job.priority, to: changes.priority },
      });
    }

    const assigned: { recruiterId?: string | null; hiringManagerId?: string | null } = {};
    for (const [key, role, current] of [
      ["recruiterId", "recruiter", job.recruiter],
      ["hiringManagerId", "hiring_manager", job.hiringManager],
    ] as const) {
      const next = changes[key];
      if (next === undefined || next === job[key]) continue;
      data[key] = next;
      assigned[key] = next;
      events.push({
        type: "job.assigned",
        payload: {
          role,
          from: current?.name ?? null,
          to: next ? (people.get(next) ?? null) : null,
        },
      });
    }

    const edited: string[] = Object.entries(fields)
      .filter(([key, value]) => !isDeepStrictEqual(value, job[key as keyof typeof job]))
      .map(([key]) => key);
    if (changes.requirements !== undefined) {
      const next = requirementData(changes.requirements);
      const current = requirementData(job.requirements);
      if (!isDeepStrictEqual(next, current)) {
        edited.push("requirements");
        await tx.jobRequirement.deleteMany({ where: { jobId } });
        await tx.jobRequirement.createMany({
          data: next.map((item) => ({ ...item, jobId })),
        });
      }
    }
    if (edited.length > 0) {
      events.push({ type: "job.updated", payload: { fields: edited } });
    }

    await tx.job.update({ where: { id: jobId }, data, select: { id: true } });
    await recordActivity(
      tx,
      {
        organizationId,
        workspaceId,
        jobId,
        entityType: "job",
        entityId: jobId,
        actorId,
        workflow,
      },
      events,
    );
    return {
      assigned,
      orgSlug: job.organization.slug,
      title: fields.title ?? job.title,
      reindex: SEARCH_PROFILE_FIELDS.some((key) => edited.includes(key)),
    };
  };

  const result = holdsOrgLock
    ? await withOrganizationLock(organizationId, write)
    : await prisma.$transaction(write);

  notifyAssignees({
    actorId: workflow ? null : actorId,
    orgSlug: result.orgSlug,
    jobId,
    title: result.title,
    ...result.assigned,
  });
  if (result.reindex) await refreshJobSearchProfile(jobId);
}

/** Applies one change to many jobs. Each job passes or fails on its own. */
export async function updateJobs(input: {
  organizationId: string;
  /** Workspaces the actor can open. Jobs anywhere else count as not found. */
  workspaceIds: string[];
  jobIds: string[];
  actorId: string;
  changes: JobPlacementInput;
}) {
  const found = await prisma.job.findMany({
    where: {
      id: { in: input.jobIds },
      organizationId: input.organizationId,
      workspaceId: { in: input.workspaceIds },
    },
    select: { id: true, title: true },
  });
  const titles = new Map(found.map((job) => [job.id, job.title]));
  const updated: string[] = [];
  const failed: Array<{ id: string; title: string | null; error: string }> = [];
  for (const id of new Set(input.jobIds)) {
    const title = titles.get(id) ?? null;
    try {
      if (title === null) throw new ServiceError(404, "Job not found");
      await updateJob({ jobId: id, actorId: input.actorId, changes: input.changes });
      updated.push(id);
    } catch (error) {
      const refusal = toErrorResponse(error);
      if (!refusal) throw error;
      failed.push({ id, title, error: refusal.body.error });
    }
  }
  return { updated, failed };
}

export async function deleteJob(input: { jobId: string; actorId: string }) {
  const { jobId, actorId } = input;
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    select: { organizationId: true, workspaceId: true, title: true },
  });
  if (!job) throw new ServiceError(404, "Job not found");
  const access = await requireWorkspaceJobManager(
    job.organizationId,
    job.workspaceId,
    actorId,
  );
  if (!access) throw new ServiceError(403, "Forbidden");

  const files = isR2Configured()
    ? await prisma.storedFile.findMany({ where: { jobId }, select: { key: true } })
    : [];
  await prisma.$transaction(async (tx) => {
    // The status is part of the delete, so a job published a moment ago survives.
    const deleted = await tx.job.deleteMany({ where: { id: jobId, status: "draft" } });
    if (deleted.count === 0) {
      throw new ServiceError(
        400,
        "Only draft jobs can be deleted. Close published jobs instead.",
      );
    }
    await recordActivity(
      tx,
      {
        organizationId: job.organizationId,
        workspaceId: job.workspaceId,
        jobId: null,
        entityType: "job",
        entityId: jobId,
        actorId,
      },
      [{ type: "job.deleted", payload: { title: job.title } }],
    );
  });
  await Promise.all(files.map((file) => deleteObjectQuiet(file.key)));
}
