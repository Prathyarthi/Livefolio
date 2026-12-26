"use client";

import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PRIORITY_LABELS } from "@/features/jobs/components/job-bits";
import { EMPLOYMENT_TYPE_LABELS, WORKPLACE_TYPE_LABELS } from "@/features/jobs/constants/labels";
import type { JobFieldDef } from "@/features/jobs/lib/job-fields";
import { JOB_PRIORITIES } from "@/features/jobs/lib/stages";
import type { Condition, WorkflowStep } from "@/features/workflows/lib/definition";
import { cn } from "@/lib/utils";

export type Option = { value: string; label: string };

const NOBODY = "nobody";
const STAY = "stay";

export const toOptions = (labels: Record<string, string>): Option[] =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

const ROLE_OPTIONS: Option[] = [
  { value: "recruiter", label: "The job's recruiter" },
  { value: "hiring_manager", label: "The job's hiring manager" },
];

export function newStep(type: WorkflowStep["type"]): WorkflowStep {
  switch (type) {
    case "approval":
      return { type, approver: "hiring_manager", dueDays: null, rejectStageId: null };
    case "move":
      return { type, stageId: "" };
    case "priority":
      return { type, priority: "high" };
    case "assign":
      return { type, role: "recruiter", userId: "" };
    case "task":
      return { type, title: "", assignee: "recruiter", dueDays: null };
    case "notify":
      return { type, to: "recruiter", message: "" };
    case "wait":
      return { type, days: 1 };
  }
}

export function Choice({
  id,
  label,
  value,
  options,
  placeholder = "Choose",
  className = "w-full sm:w-auto sm:min-w-40",
  onChange,
}: {
  id?: string;
  label?: string;
  value: string;
  options: Option[];
  placeholder?: string;
  className?: string;
  onChange: (value: string) => void;
}) {
  return (
    <Select
      // A value that is no longer offered shows as not chosen.
      value={options.some((option) => option.value === value) ? value : ""}
      onValueChange={(next) => next && onChange(next)}
    >
      <SelectTrigger
        id={id}
        aria-label={label}
        className={cn("self-start text-text-primary", className)}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Days({
  label,
  value,
  required,
  onChange,
}: {
  label: string;
  value: number | null;
  required?: boolean;
  onChange: (value: number | null) => void;
}) {
  return (
    <Input
      type="number"
      min={1}
      max={90}
      aria-label={label}
      value={value || ""}
      required={required}
      placeholder={required ? undefined : "–"}
      className="w-18"
      onChange={(event) => onChange(Number(event.target.value) || null)}
    />
  );
}

const LINE = "flex flex-wrap items-center gap-2 text-sm text-text-secondary";

/** The settings of one step. */
export function StepFields({
  step,
  people,
  stages,
  onChange,
}: {
  step: WorkflowStep;
  people: Option[];
  stages: Option[];
  onChange: (change: Partial<WorkflowStep>) => void;
}) {
  const anyone = [...ROLE_OPTIONS, ...people];
  switch (step.type) {
    case "approval":
      return (
        <div className="flex flex-col gap-2">
          <div className={LINE}>
            <Choice
              label="Approver"
              value={step.approver}
              options={anyone}
              onChange={(approver) => onChange({ approver })}
            />
            <span className="flex items-center gap-2">
              Remind after
              <Days
                label="Days until the reminder"
                value={step.dueDays}
                onChange={(dueDays) => onChange({ dueDays })}
              />
              days
            </span>
          </div>
          <div className={LINE}>
            If rejected, move the job to
            <Choice
              label="Stage after a rejection"
              value={step.rejectStageId ?? STAY}
              options={[{ value: STAY, label: "Nowhere, leave it" }, ...stages]}
              onChange={(next) => onChange({ rejectStageId: next === STAY ? null : next })}
            />
          </div>
        </div>
      );
    case "move":
      return (
        <Choice
          label="Stage"
          placeholder="Choose a stage"
          value={step.stageId}
          options={stages}
          onChange={(stageId) => onChange({ stageId })}
        />
      );
    case "priority":
      return (
        <Choice
          label="Priority"
          value={step.priority}
          options={JOB_PRIORITIES.map((value) => ({ value, label: PRIORITY_LABELS[value] }))}
          onChange={(priority) => onChange({ priority } as Partial<WorkflowStep>)}
        />
      );
    case "assign":
      return (
        <div className={LINE}>
          <Choice
            label="Person"
            placeholder="Choose a person"
            value={step.userId}
            options={people}
            onChange={(userId) => onChange({ userId })}
          />
          as
          <Choice
            label="Role on the job"
            value={step.role}
            options={[
              { value: "recruiter", label: "Recruiter" },
              { value: "hiring_manager", label: "Hiring manager" },
            ]}
            onChange={(role) => onChange({ role } as Partial<WorkflowStep>)}
          />
        </div>
      );
    case "task":
      return (
        <div className="flex flex-col gap-2">
          <Input
            aria-label="Task"
            value={step.title}
            required
            maxLength={200}
            placeholder="What needs to be done"
            onChange={(event) => onChange({ title: event.target.value })}
          />
          <div className={LINE}>
            <Choice
              label="Who does it"
              value={step.assignee ?? NOBODY}
              options={[...anyone, { value: NOBODY, label: "Nobody yet" }]}
              onChange={(next) => onChange({ assignee: next === NOBODY ? null : next })}
            />
            <span className="flex items-center gap-2">
              Due in
              <Days
                label="Days until it's due"
                value={step.dueDays}
                onChange={(dueDays) => onChange({ dueDays })}
              />
              days
            </span>
          </div>
        </div>
      );
    case "notify":
      return (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Choice
            label="Who to notify"
            value={step.to}
            options={anyone}
            onChange={(to) => onChange({ to })}
          />
          <Input
            aria-label="Message"
            value={step.message}
            required
            maxLength={300}
            placeholder="Message. The job's name is added."
            onChange={(event) => onChange({ message: event.target.value })}
          />
        </div>
      );
    case "wait":
      return (
        <div className={LINE}>
          <Days
            label="Days to wait"
            value={step.days}
            required
            onChange={(days) => onChange({ days: days ?? 0 })}
          />
          {step.days === 1 ? "day" : "days"}
        </div>
      );
  }
}

export type ConditionContext = {
  people: Option[];
  departments: string[];
  fields: JobFieldDef[];
};

export const NEW_CONDITION: Condition = { field: "department", op: "is", value: "" };

const FIELD_OPTIONS: Option[] = [
  { value: "department", label: "Department" },
  { value: "priority", label: "Priority" },
  { value: "employmentType", label: "Employment type" },
  { value: "workplaceType", label: "Workplace type" },
  { value: "recruiterId", label: "Recruiter" },
  { value: "hiringManagerId", label: "Hiring manager" },
];

const OP_LABELS: Record<Condition["op"], string> = {
  is: "is",
  is_not: "is not",
  at_least: "is at least",
  at_most: "is at most",
};

/** The values to choose from. Null when it has to be typed. */
function valueOptions(
  field: string,
  def: JobFieldDef | undefined,
  { people, departments }: ConditionContext,
): Option[] | null {
  const same = (values: readonly string[]) => values.map((value) => ({ value, label: value }));
  if (def) {
    if (def.type === "yes_no") return same(["Yes", "No"]);
    return def.type === "choice" ? same(def.options) : null;
  }
  if (field === "priority") {
    return JOB_PRIORITIES.map((value) => ({ value, label: PRIORITY_LABELS[value] }));
  }
  if (field === "employmentType") return toOptions(EMPLOYMENT_TYPE_LABELS);
  if (field === "workplaceType") return toOptions(WORKPLACE_TYPE_LABELS);
  if (field === "department") return departments.length > 0 ? same(departments) : null;
  return people;
}

export function ConditionFields({
  condition,
  context,
  onChange,
}: {
  condition: Condition;
  context: ConditionContext;
  onChange: (condition: Condition) => void;
}) {
  const { field, op, value } = condition;
  const def = context.fields.find((item) => `field:${item.id}` === field);
  const values = valueOptions(field, def, context);
  const ops: Array<Condition["op"]> =
    def?.type === "number" ? ["is", "is_not", "at_least", "at_most"] : ["is", "is_not"];
  return (
    <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,1.2fr)_8rem_minmax(0,1.4fr)]">
      <Choice
        label="Field"
        className="w-full"
        value={field}
        options={[
          ...FIELD_OPTIONS,
          ...context.fields.map((item) => ({ value: `field:${item.id}`, label: item.label })),
        ]}
        onChange={(next) => onChange({ field: next, op: "is", value: "" })}
      />
      <Choice
        label="Comparison"
        className="w-full"
        value={op}
        options={ops.map((item) => ({ value: item, label: OP_LABELS[item] }))}
        onChange={(next) => onChange({ ...condition, op: next as Condition["op"] })}
      />
      {values ? (
        <Choice
          label="Value"
          className="w-full"
          placeholder="Choose a value"
          value={value}
          options={values}
          onChange={(next) => onChange({ ...condition, value: next })}
        />
      ) : (
        <Input
          aria-label="Value"
          type={def?.type === "number" || def?.type === "date" ? def.type : "text"}
          step={def?.type === "number" ? "any" : undefined}
          value={value}
          required
          maxLength={200}
          onChange={(event) => onChange({ ...condition, value: event.target.value })}
        />
      )}
    </div>
  );
}
