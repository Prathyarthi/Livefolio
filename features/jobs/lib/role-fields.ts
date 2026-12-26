import type { Job, JobInput, JobRequirement } from "@/features/jobs/api/use-jobs";
import {
  normalizeScreeningQuestionsForSave,
  parseScreeningQuestions,
  type ScreeningQuestion,
} from "@/features/jobs/lib/screening-questions";
import { fieldDefFor, labelKey, parseJobFieldDefs } from "@/features/jobs/lib/job-fields";
import { stripRichTextToPlain } from "@/lib/rich-text";

export const SENIORITY_OPTIONS = [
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

export const SALARY_PERIOD_OPTIONS = ["year", "month", "hour"] as const;

export const EDUCATION_OPTIONS = [
  "none",
  "high_school",
  "associate",
  "bachelor",
  "master",
  "phd",
] as const;

export const CURRENCY_OPTIONS = [
  "USD",
  "INR",
  "EUR",
  "GBP",
  "CAD",
  "AUD",
  "SGD",
  "JPY",
] as const;

export type RequirementDraft = JobRequirement & { key: string };

export type CustomFieldDraft = {
  id: string;
  label: string;
  value: string;
};

export type JobRoleFormState = {
  title: string;
  description: string;
  department: string;
  location: string;
  employmentType: string;
  workplaceType: string;
  experienceMin: string;
  experienceMax: string;
  salaryMin: string;
  salaryMax: string;
  salaryCurrency: string;
  applicationDeadline: string;
  responsibilities: string;
  qualifications: string;
  benefits: string;
  customFields: CustomFieldDraft[];
  requirements: RequirementDraft[];
  screeningQuestions: ScreeningQuestion[];
};

export function emptyRequirement(
  type: "required" | "preferred" = "required",
): RequirementDraft {
  return {
    key: crypto.randomUUID(),
    type,
    category: "skill",
    label: "",
  };
}

export function emptyJobRoleForm(): JobRoleFormState {
  return {
    title: "",
    description: "",
    department: "",
    location: "",
    employmentType: "full_time",
    workplaceType: "hybrid",
    experienceMin: "",
    experienceMax: "",
    salaryMin: "",
    salaryMax: "",
    salaryCurrency: "USD",
    applicationDeadline: "",
    responsibilities: "",
    qualifications: "",
    benefits: "",
    customFields: [],
    requirements: [emptyRequirement("required")],
    screeningQuestions: [],
  };
}

/**
 * Swaps in a workspace's fields when it is chosen or changed. Anything the
 * person already filled in, or added themselves, stays. Team-only answers of
 * the previous workspace don't: here they would be ordinary, public details.
 */
export function applyWorkspaceFields(
  current: CustomFieldDraft[],
  next: unknown,
  previous?: unknown,
): CustomFieldDraft[] {
  const defs = parseJobFieldDefs(next).filter((def) => !def.removed);
  const oldDefs = parseJobFieldDefs(previous);
  const kept = current.flatMap((field) => {
    const old = fieldDefFor(oldDefs, field);
    const own = fieldDefFor(defs, field);
    if (old?.internal && !own?.internal) return [];
    if (own) {
      return [{ ...field, id: own.id, label: own.id === field.id ? own.label : field.label }];
    }
    return old && !field.value.trim() ? [] : [field];
  });
  const taken = new Set(kept.map((field) => labelKey(field.label)));
  const added = defs
    .filter((def) => !taken.has(labelKey(def.label)))
    .map((def) => ({ id: def.id, label: def.label, value: "" }));
  return [...kept, ...added];
}

export function jobToFormState(job: Job): JobRoleFormState {
  return {
    title: job.title,
    description: job.description,
    department: job.department ?? "",
    location: job.location ?? "",
    employmentType: job.employmentType ?? "full_time",
    workplaceType: job.workplaceType ?? "hybrid",
    experienceMin: job.experienceMin != null ? String(job.experienceMin) : "",
    experienceMax: job.experienceMax != null ? String(job.experienceMax) : "",
    salaryMin: job.salaryMin != null ? String(job.salaryMin) : "",
    salaryMax: job.salaryMax != null ? String(job.salaryMax) : "",
    salaryCurrency: job.salaryCurrency || "USD",
    applicationDeadline: job.applicationDeadline
      ? job.applicationDeadline.slice(0, 10)
      : "",
    responsibilities: job.responsibilities ?? "",
    qualifications: job.qualifications ?? "",
    benefits: job.benefits ?? "",
    customFields: Array.isArray(job.customFields)
      ? (job.customFields as CustomFieldDraft[])
      : [],
    screeningQuestions: parseScreeningQuestions(job.screeningQuestions),
    requirements:
      job.requirements.length > 0
        ? job.requirements.map((req) => ({
            key: req.id ?? crypto.randomUUID(),
            ...req,
          }))
        : [emptyRequirement("required")],
  };
}

export function validateJobRoleForm(state: JobRoleFormState): string | null {
  if (!stripRichTextToPlain(state.title) || !stripRichTextToPlain(state.description)) {
    return "Title and description are required";
  }
  const screening = normalizeScreeningQuestionsForSave(state.screeningQuestions);
  if (!screening.ok) return screening.error;
  return null;
}

function trimOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseOptionalInt(value: string): number | null {
  if (!value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

export function formStateToJobInput(state: JobRoleFormState): JobInput {
  return {
    title: state.title.trim(),
    description: state.description.trim(),
    department: trimOrNull(state.department),
    location: trimOrNull(state.location),
    employmentType: state.employmentType || null,
    workplaceType: state.workplaceType || null,
    experienceMin: parseOptionalInt(state.experienceMin),
    experienceMax: parseOptionalInt(state.experienceMax),
    salaryMin: parseOptionalInt(state.salaryMin),
    salaryMax: parseOptionalInt(state.salaryMax),
    salaryCurrency: state.salaryCurrency || "USD",
    applicationDeadline: state.applicationDeadline || null,
    responsibilities: trimOrNull(state.responsibilities),
    qualifications: trimOrNull(state.qualifications),
    benefits: trimOrNull(state.benefits),
    customFields: state.customFields.filter((f) => f.label.trim() && f.value.trim()),
    screeningQuestions: (() => {
      const result = normalizeScreeningQuestionsForSave(
        state.screeningQuestions,
      );
      return result.ok ? result.questions : [];
    })(),
    requirements: state.requirements
      .filter((r) => r.label.trim())
      .map(({ type, category, label, description }, index) => ({
        type,
        category,
        label: label.trim(),
        description: description ?? null,
        sortOrder: index,
      })),
  };
}
