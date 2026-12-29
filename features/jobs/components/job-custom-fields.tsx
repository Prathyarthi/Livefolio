"use client";

import { Plus, X } from "lucide-react";
import { RichTextEditor } from "@/components/rich-text-editor";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FormSection } from "@/features/jobs/components/job-form-section";
import { parseJobFieldDefs, type JobFieldDef } from "@/features/jobs/lib/job-fields";
import type { CustomFieldDraft } from "@/features/jobs/lib/role-fields";

/** Select items can't have an empty value, and "none" could be a real option. */
const EMPTY = "__empty__";

function FieldInput({
  def,
  id,
  value,
  onChange,
}: {
  def: JobFieldDef;
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  if (def.type === "text") {
    return <RichTextEditor id={id} singleLine value={value} onChange={onChange} />;
  }
  if (def.type === "number" || def.type === "date") {
    return (
      <Input
        id={id}
        type={def.type}
        step={def.type === "number" ? "any" : undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }
  const options = def.type === "yes_no" ? ["Yes", "No"] : def.options;
  // An answer picked before the options changed still shows.
  const shown = value && !options.includes(value) ? [value, ...options] : options;
  return (
    <Select
      value={value || EMPTY}
      onValueChange={(next) => onChange(next === EMPTY ? "" : next)}
    >
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={EMPTY}>Not set</SelectItem>
        {shown.map((option) => (
          <SelectItem key={option} value={option}>
            {option}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** The workspace's own fields, then any details added to this job alone. */
export function JobCustomFields({
  values,
  fieldDefs,
  onChange,
}: {
  values: CustomFieldDraft[];
  fieldDefs: unknown;
  onChange: (values: CustomFieldDraft[]) => void;
}) {
  const defs = parseJobFieldDefs(fieldDefs);
  const known = new Set(defs.map((def) => def.id));
  // Matched by id only, so a detail doesn't jump away while its name is typed.
  const details = values.filter((field) => !known.has(field.id));
  const patch = (id: string, change: Partial<CustomFieldDraft>) =>
    onChange(values.map((field) => (field.id === id ? { ...field, ...change } : field)));

  function answer(def: JobFieldDef, value: string) {
    if (values.some((field) => field.id === def.id)) patch(def.id, { value });
    else onChange([...values, { id: def.id, label: def.label, value }]);
  }

  return (
    <FormSection
      title="More details"
      description="Candidates see these unless a field is marked team only."
    >
      <div className="grid gap-4 empty:hidden sm:grid-cols-2">
        {defs
          .filter((def) => !def.removed)
          .map((def) => {
            const hints = [def.required && "required to publish", def.internal && "team only"]
              .filter(Boolean)
              .join(", ");
            return (
              <Field key={def.id}>
                <FieldLabel htmlFor={`job-field-${def.id}`}>
                  {def.label}
                  {hints ? <span className="font-normal text-text-muted">({hints})</span> : null}
                </FieldLabel>
                <FieldInput
                  def={def}
                  id={`job-field-${def.id}`}
                  value={values.find((field) => field.id === def.id)?.value ?? ""}
                  onChange={(value) => answer(def, value)}
                />
              </Field>
            );
          })}
      </div>
      {details.map((field, index) => (
        <div
          key={field.id}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
        >
          <Input
            aria-label={`Name of detail ${index + 1}`}
            value={field.label}
            placeholder="Name, like Travel"
            onChange={(event) => patch(field.id, { label: event.target.value })}
          />
          <div className="order-3 col-span-2 min-w-0 sm:order-none sm:col-span-1">
            <RichTextEditor
              id={`job-detail-${field.id}`}
              singleLine
              value={field.value}
              onChange={(value) => patch(field.id, { value })}
              placeholder="Value, like 20%"
            />
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-9"
            aria-label={`Remove ${field.label || `detail ${index + 1}`}`}
            onClick={() => onChange(values.filter((item) => item.id !== field.id))}
          >
            <X aria-hidden />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="self-start"
        onClick={() => onChange([...values, { id: crypto.randomUUID(), label: "", value: "" }])}
      >
        <Plus data-icon="inline-start" aria-hidden />
        Add a detail
      </Button>
    </FormSection>
  );
}
