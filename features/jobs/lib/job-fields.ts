/**
 * Fields a workspace adds to its jobs. The definitions live on the workspace,
 * and each job keeps its answers as `{ id, label, value }`, next to any one-off
 * details typed on that job alone.
 */
export const JOB_FIELD_TYPES = ["text", "number", "date", "yes_no", "choice"] as const;
export type JobFieldType = (typeof JOB_FIELD_TYPES)[number];

export const JOB_FIELD_TYPE_LABELS: Record<JobFieldType, string> = {
  text: "Text",
  number: "Number",
  date: "Date",
  yes_no: "Yes or no",
  choice: "List of options",
};

export type JobFieldDef = {
  id: string;
  label: string;
  type: JobFieldType;
  /** For lists of options only. */
  options: string[];
  /** Has to be filled in before a job is published. */
  required: boolean;
  /** Never shown to candidates. */
  internal: boolean;
  /** Deleted, but remembered so its old answers stay hidden from candidates. */
  removed?: boolean;
};

export type JobFieldValue = { id: string; label: string; value: string };

const MAX_FIELDS = 30;
const MAX_OPTIONS = 50;
const MAX_LABEL = 120;
const MAX_VALUES = 100;
const MAX_VALUE = 5000;

type Loose = Record<string, unknown>;
const isObject = (value: unknown): value is Loose =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const asText = (value: unknown) => (typeof value === "string" ? value.trim() : "");
export const labelKey = (label?: string) => (label ?? "").trim().toLowerCase();

/** Reads stored definitions. Older ones only have a name, so they become text. */
export function parseJobFieldDefs(raw: unknown): JobFieldDef[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isObject).flatMap((item) => {
    const label = asText(item.label);
    if (!label) return [];
    const type = JOB_FIELD_TYPES.find((known) => known === item.type) ?? "text";
    return [
      {
        id: asText(item.id) || labelKey(label),
        label,
        type,
        options:
          type === "choice" && Array.isArray(item.options)
            ? item.options.map(asText).filter(Boolean)
            : [],
        required: item.required === true,
        internal: item.internal === true,
        ...(item.removed === true ? { removed: true } : {}),
      },
    ];
  });
}

/** The fields people fill in today. */
export function activeJobFields(raw: unknown): JobFieldDef[] {
  return parseJobFieldDefs(raw).filter((def) => !def.removed);
}

export function parseJobFieldValues(raw: unknown): JobFieldValue[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isObject).flatMap((item) => {
    const label = asText(item.label);
    const value = asText(item.value);
    return label && value ? [{ id: asText(item.id) || labelKey(label), label, value }] : [];
  });
}

/** The definition an answer belongs to, if any. Current fields win over deleted ones. */
export function fieldDefFor(
  defs: readonly JobFieldDef[],
  field: { id?: string; label?: string },
): JobFieldDef | undefined {
  for (const group of [defs.filter((def) => !def.removed), defs.filter((def) => def.removed)]) {
    const match =
      group.find((def) => def.id === field.id) ??
      group.find((def) => labelKey(def.label) === labelKey(field.label));
    if (match) return match;
  }
  return undefined;
}

/** Checks edited definitions, and remembers team-only fields that went away. */
export function checkJobFieldDefs(
  previous: unknown,
  next: unknown,
): { ok: true; fields: JobFieldDef[] } | { ok: false; error: string } {
  if (next !== null && !Array.isArray(next)) return { ok: false, error: "Invalid job fields" };
  const fields = activeJobFields(next).map((def) => ({
    ...def,
    options: [...new Set(def.options)],
  }));
  if (fields.length > MAX_FIELDS) {
    return { ok: false, error: `You can have up to ${MAX_FIELDS} job fields` };
  }
  const ids = new Set<string>();
  const labels = new Set<string>();
  for (const { id, label, type, options } of fields) {
    if (label.length > MAX_LABEL || id.length > MAX_LABEL) {
      return { ok: false, error: "That field name is too long" };
    }
    if (labels.has(labelKey(label)) || ids.has(id)) {
      return { ok: false, error: `Two fields are called ${label}` };
    }
    ids.add(id);
    labels.add(labelKey(label));
    if (type !== "choice") continue;
    if (options.length === 0) return { ok: false, error: `Add the options for ${label}` };
    if (options.length > MAX_OPTIONS || options.some((option) => option.length > MAX_LABEL)) {
      return { ok: false, error: `The options for ${label} are too long` };
    }
  }
  // A renamed field counts too: older answers may only carry its old name.
  const gone = parseJobFieldDefs(previous).filter(
    (def) => def.internal && !labels.has(labelKey(def.label)),
  );
  return { ok: true, fields: [...fields, ...gone.map((def) => ({ ...def, removed: true }))] };
}

function valueProblem(def: JobFieldDef, value: string): string | null {
  switch (def.type) {
    case "number":
      return Number.isFinite(Number(value)) ? null : `${def.label} has to be a number`;
    case "date":
      return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value))
        ? null
        : `${def.label} has to be a date`;
    case "yes_no":
      return value === "Yes" || value === "No" ? null : `${def.label} has to be Yes or No`;
    case "choice":
      return def.options.includes(value) ? null : `Pick one of the options for ${def.label}`;
    default:
      return null;
  }
}

/**
 * Cleans a job's answers and ties them to their fields. An answer that was
 * already saved stays valid even if its field has changed since.
 */
export function checkJobFieldValues(
  defs: readonly JobFieldDef[],
  next: unknown,
  previous: unknown = [],
): { ok: true; values: JobFieldValue[] } | { ok: false; error: string } {
  const before = parseJobFieldValues(previous);
  const values: JobFieldValue[] = [];
  const answered = new Set<string>();
  for (const field of parseJobFieldValues(next)) {
    const def = fieldDefFor(defs, field);
    if (!def || def.removed) {
      values.push(field);
      continue;
    }
    if (answered.has(def.id)) return { ok: false, error: `${def.label} is filled in twice` };
    answered.add(def.id);
    const kept = before.some(
      (old) => old.value === field.value && fieldDefFor(defs, old)?.id === def.id,
    );
    const problem = kept ? null : valueProblem(def, field.value);
    if (problem) return { ok: false, error: problem };
    values.push({ id: def.id, label: def.label, value: field.value });
  }
  if (values.length > MAX_VALUES || values.some((field) => field.value.length > MAX_VALUE)) {
    return { ok: false, error: "The extra details are too long" };
  }
  return { ok: true, values };
}

/** Names of required fields a job has not filled in. */
export function missingJobFields(defs: readonly JobFieldDef[], values: unknown): string[] {
  const answered = new Set(
    parseJobFieldValues(values).map((field) => fieldDefFor(defs, field)?.id),
  );
  return defs
    .filter((def) => def.required && !def.removed && !answered.has(def.id))
    .map((def) => def.label);
}

/** How an answer reads on a page. Dates are stored as 2026-01-31. */
export function formatJobFieldValue(def: JobFieldDef | undefined, value: string): string {
  if (def?.type !== "date" || valueProblem(def, value)) return value;
  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** What candidates may see: everything except team-only fields. */
export function publicJobFields(defs: readonly JobFieldDef[], values: unknown): JobFieldValue[] {
  return parseJobFieldValues(values).flatMap((field) => {
    const def = fieldDefFor(defs, field);
    if (def?.internal) return [];
    return [{ ...field, value: formatJobFieldValue(def, field.value) }];
  });
}
