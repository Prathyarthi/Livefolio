import { z } from "zod";
import {
  fieldDefFor,
  parseJobFieldValues,
  type JobFieldDef,
} from "@/features/jobs/lib/job-fields";
import { JOB_PRIORITIES } from "@/features/jobs/lib/stages";

/**
 * What a workflow does, as stored: WHEN a trigger fires, IF every condition
 * holds, THEN run the steps in order. Any step can carry its own condition.
 */

export const MAX_STEPS = 20;
export const MAX_CONDITIONS = 10;
export const MAX_WORKFLOWS = 50;

const id = z.string().min(1).max(130);
const days = z.number().int().min(1).max(90);

export const CONDITION_OPS = ["is", "is_not", "at_least", "at_most"] as const;
const condition = z.object({
  /** A name from CONDITION_FIELDS, or `field:<id>` for a workspace's own job field. */
  field: id,
  op: z.enum(CONDITION_OPS),
  value: z.string().trim().min(1).max(200),
});

/** `recruiter` and `hiring_manager` mean whoever has that role on the job. */
const person = id;
/** Only for emails, in a workflow that starts when someone applies. */
export const CANDIDATE = "candidate";
const base = { when: condition.nullish() };

const step = z.discriminatedUnion("type", [
  z.object({ ...base, type: z.literal("move"), stageId: id }),
  z.object({ ...base, type: z.literal("priority"), priority: z.enum(JOB_PRIORITIES) }),
  z.object({
    ...base,
    type: z.literal("assign"),
    role: z.enum(["recruiter", "hiring_manager"]),
    userId: id,
  }),
  z.object({
    ...base,
    type: z.literal("task"),
    title: z.string().trim().min(1).max(200),
    assignee: person.nullable(),
    dueDays: days.nullable(),
  }),
  z.object({
    ...base,
    type: z.literal("notify"),
    to: person,
    message: z.string().trim().min(1).max(300),
  }),
  z.object({
    ...base,
    type: z.literal("email"),
    to: person,
    subject: z.string().trim().min(1).max(150),
    message: z.string().trim().min(1).max(3000),
  }),
  z.object({
    ...base,
    type: z.literal("slack"),
    integrationId: id,
    message: z.string().trim().min(1).max(1000),
  }),
  z.object({ ...base, type: z.literal("webhook"), integrationId: id }),
  /** Starts the agent and moves on. What it suggests waits for a person. */
  z.object({ ...base, type: z.literal("agent"), agentId: id }),
]);

const trigger = z.discriminatedUnion("type", [
  z.object({ type: z.literal("stage"), stageId: id }),
  z.object({ type: z.literal("created") }),
  z.object({ type: z.literal("application") }),
  z.object({ type: z.literal("manual") }),
]);

const definition = z.object({
  trigger,
  conditions: z.array(condition).max(MAX_CONDITIONS),
  steps: z.array(step).min(1).max(MAX_STEPS),
});

export type Condition = z.infer<typeof condition>;
export type WorkflowTrigger = z.infer<typeof trigger>;
export type WorkflowStep = z.infer<typeof step>;
export type WorkflowDefinition = z.infer<typeof definition>;

export function parseDefinition(raw: unknown): WorkflowDefinition | null {
  const result = definition.safeParse(raw);
  return result.success ? result.data : null;
}

export const CONDITION_FIELDS = [
  "department",
  "priority",
  "employmentType",
  "workplaceType",
  "recruiterId",
  "hiringManagerId",
] as const;
export type ConditionField = (typeof CONDITION_FIELDS)[number];

export type ConditionJob = Record<ConditionField, string | null> & { customFields: unknown };

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** An empty value never equals anything, so it only passes "is not". */
export function matchesCondition(
  job: ConditionJob,
  { field, op, value }: Condition,
  fields: readonly JobFieldDef[] = [],
): boolean {
  const actual = field.startsWith("field:")
    ? (parseJobFieldValues(job.customFields).find(
        (entry) => (fieldDefFor(fields, entry)?.id ?? entry.id) === field.slice(6),
      )?.value ?? null)
    : ((job[field as ConditionField] as string | null | undefined) ?? null);
  if (op === "is") return actual !== null && same(actual, value);
  if (op === "is_not") return actual === null || !same(actual, value);
  if (actual === null || Number.isNaN(Number(actual))) return false;
  return op === "at_least" ? Number(actual) >= Number(value) : Number(actual) <= Number(value);
}

export function matchesAll(
  job: ConditionJob,
  conditions: readonly Condition[],
  fields?: readonly JobFieldDef[],
) {
  return conditions.every((item) => matchesCondition(job, item, fields));
}

export function usesStage(raw: unknown, stageId: string): boolean {
  const parsed = parseDefinition(raw);
  if (!parsed) return false;
  return (
    (parsed.trigger.type === "stage" && parsed.trigger.stageId === stageId) ||
    parsed.steps.some((item) => item.type === "move" && item.stageId === stageId)
  );
}

export function usesIntegration(raw: unknown, integrationId: string): boolean {
  return Boolean(
    parseDefinition(raw)?.steps.some(
      (item) => "integrationId" in item && item.integrationId === integrationId,
    ),
  );
}

export function usesAgent(raw: unknown, agentId: string): boolean {
  return Boolean(
    parseDefinition(raw)?.steps.some((item) => item.type === "agent" && item.agentId === agentId),
  );
}

export type DefinitionContext = {
  /** Integrations its workspace can use, with their kind. */
  integrations: ReadonlyMap<string, string>;
  /** Agents its workspace can use that look at one job. */
  agentIds: ReadonlySet<string>;
  stageIds: ReadonlySet<string>;
  /** People who can open the workspaces it runs in. */
  personIds: ReadonlySet<string>;
  /** Fields of its workspace. Empty when it runs in all of them. */
  fields: readonly JobFieldDef[];
};

/** Checks a definition someone is saving against the company it belongs to. */
export function checkDefinition(
  raw: unknown,
  context: DefinitionContext,
): { ok: true; definition: WorkflowDefinition } | { ok: false; error: string } {
  const result = definition.safeParse(raw);
  if (!result.success) {
    const [key, index] = result.error.issues[0]?.path ?? [];
    if (key === "steps" && typeof index === "number") {
      return { ok: false, error: `Fill in everything for step ${index + 1}` };
    }
    if (key === "steps") return { ok: false, error: `Add between 1 and ${MAX_STEPS} steps` };
    if (key === "conditions") return { ok: false, error: "Fill in every condition" };
    return { ok: false, error: "Choose what starts this workflow" };
  }
  const { trigger: start, conditions, steps } = result.data;
  const gone = (what: string, at?: number) => ({
    ok: false as const,
    error: `${at === undefined ? "" : `Step ${at + 1}: `}That ${what} isn't available. Choose another.`,
  });
  const knownPerson = (ref: string) =>
    ref === "recruiter" || ref === "hiring_manager" || context.personIds.has(ref);
  const badCondition = (item: Condition) => {
    if (item.field.startsWith("field:")) {
      const def = context.fields.find((field) => field.id === item.field.slice(6));
      if (!def || def.removed) return true;
    } else if (!(CONDITION_FIELDS as readonly string[]).includes(item.field)) {
      return true;
    }
    return (
      (item.op === "at_least" || item.op === "at_most") && Number.isNaN(Number(item.value))
    );
  };

  if (start.type === "stage" && !context.stageIds.has(start.stageId)) return gone("stage");
  if (conditions.some(badCondition)) return gone("condition");
  for (const [at, item] of steps.entries()) {
    if (item.when && badCondition(item.when)) return gone("condition", at);
    if (item.type === "move" && !context.stageIds.has(item.stageId)) return gone("stage", at);
    if (item.type === "assign" && !context.personIds.has(item.userId)) return gone("person", at);
    if (item.type === "task" && item.assignee && !knownPerson(item.assignee)) {
      return gone("person", at);
    }
    if (item.type === "agent" && !context.agentIds.has(item.agentId)) return gone("agent", at);
    if (item.type === "notify" && !knownPerson(item.to)) return gone("person", at);
    if (item.type === "email") {
      const toCandidate = item.to === CANDIDATE && start.type === "application";
      if (!toCandidate && !knownPerson(item.to)) return gone("person", at);
    }
    if ("integrationId" in item && context.integrations.get(item.integrationId) !== item.type) {
      return gone(item.type === "slack" ? "Slack channel" : "webhook", at);
    }
  }
  return { ok: true, definition: result.data };
}

export type RunStatus = "queued" | "done" | "failed" | "cancelled";

export type RunLogEntry = { step: number; text: string; at: string };
