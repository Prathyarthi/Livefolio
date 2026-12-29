import { JOB_PRIORITIES, JOB_STATUSES } from "@/features/jobs/lib/stages";

/** A job counts as quiet after this long without a change by anyone. */
export const QUIET_JOB_DAYS = 14;

/** Filter value for "nobody assigned". */
export const UNASSIGNED = "none";

export const JOB_SORTS = [
  "activity",
  "created",
  "title",
  "stage",
  "applicants",
  "deadline",
] as const;
export type JobSort = (typeof JOB_SORTS)[number];

export type JobFilters = {
  workspace: string | null;
  q: string;
  stages: string[];
  statuses: string[];
  priorities: string[];
  recruiter: string | null;
  hiringManager: string | null;
  department: string | null;
  /** One of the workspace's own fields, and the answer to look for. */
  field: { id: string; value: string } | null;
  quiet: boolean;
};

type Query = Record<string, string | undefined>;

function list(value: string | undefined, allowed?: readonly string[]) {
  const items = (value ?? "").split(",").map((item) => item.trim()).filter(Boolean);
  const unique = [...new Set(items)].slice(0, 50);
  return allowed ? unique.filter((item) => allowed.includes(item)) : unique;
}

function text(value: string | undefined) {
  return value?.trim().slice(0, 200) || null;
}

function fieldAnswer(value: string | undefined): JobFilters["field"] {
  const [, id, answer] = /^([^:]{1,120}):(.{1,120})$/.exec(value?.trim() ?? "") ?? [];
  return id && answer ? { id, value: answer } : null;
}

/** Reads filters from a URL. The page and the API share it, so they agree. */
export function parseJobFilters(query: Query): JobFilters {
  return {
    workspace: text(query.workspace),
    q: text(query.q) ?? "",
    stages: list(query.stage),
    statuses: list(query.status, JOB_STATUSES),
    priorities: list(query.priority, JOB_PRIORITIES),
    recruiter: text(query.recruiter),
    hiringManager: text(query.manager),
    department: text(query.department),
    field: fieldAnswer(query.field),
    quiet: query.quiet === "1",
  };
}

export function jobFilterParams(filters: Partial<JobFilters>): URLSearchParams {
  const params = new URLSearchParams();
  const set = (key: string, value: string | null | undefined) => {
    if (value) params.set(key, value);
  };
  set("workspace", filters.workspace);
  set("q", filters.q?.trim());
  set("stage", filters.stages?.join(","));
  set("status", filters.statuses?.join(","));
  set("priority", filters.priorities?.join(","));
  set("recruiter", filters.recruiter);
  set("manager", filters.hiringManager);
  set("department", filters.department);
  set("field", filters.field && `${filters.field.id}:${filters.field.value}`);
  if (filters.quiet) params.set("quiet", "1");
  return params;
}

/** How many filters are narrowing the view, leaving out search and workspace. */
export function activeFilterCount(filters: JobFilters): number {
  return [
    filters.stages.length > 0,
    filters.statuses.length > 0,
    filters.priorities.length > 0,
    filters.recruiter,
    filters.hiringManager,
    filters.department,
    filters.field,
    filters.quiet,
  ].filter(Boolean).length;
}

export function parseJobSort(query: Query): { sort: JobSort; dir: "asc" | "desc" } {
  const sort = (JOB_SORTS as readonly string[]).includes(query.sort ?? "")
    ? (query.sort as JobSort)
    : "activity";
  const natural = sort === "title" || sort === "stage" || sort === "deadline" ? "asc" : "desc";
  const dir = query.dir === "asc" || query.dir === "desc" ? query.dir : natural;
  return { sort, dir };
}

/**
 * The part of the jobs page's address that a saved view remembers, always
 * written the same way so two views can be compared. The page number is left out.
 */
export function jobViewQuery(query: Query): string {
  const params = jobFilterParams(parseJobFilters(query));
  if (query.view === "list") {
    const { sort, dir } = parseJobSort(query);
    params.set("view", "list");
    params.set("sort", sort);
    params.set("dir", dir);
  }
  return params.toString();
}
