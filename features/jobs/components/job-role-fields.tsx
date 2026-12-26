"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RichTextEditor } from "@/components/rich-text-editor";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import {
  CURRENCY_OPTIONS,
  EDUCATION_OPTIONS,
  SENIORITY_OPTIONS,
  SALARY_PERIOD_OPTIONS,
  emptyRequirement,
  type JobRoleFormState,
} from "@/features/jobs/lib/role-fields";
import {
  EDUCATION_LABELS,
  SENIORITY_LABELS,
  SALARY_PERIOD_LABELS,
} from "@/features/jobs/constants/labels";
import { JobScreeningQuestionsFields } from "@/features/jobs/components/job-screening-questions-fields";

function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="border-t border-border-default pt-8 first:border-t-0 first:pt-0">
      <FieldSet className="min-w-0 gap-4">
        <FieldLegend
          variant="label"
          className={cn("font-semibold", description ? "mb-1" : "mb-3")}
        >
          {title}
        </FieldLegend>
        {description ? <FieldDescription>{description}</FieldDescription> : null}
        <FieldGroup className="gap-4">{children}</FieldGroup>
      </FieldSet>
    </div>
  );
}

export function JobRoleFields({
  values,
  onChange,
  descriptionExtra,
}: {
  values: JobRoleFormState;
  onChange: (patch: Partial<JobRoleFormState>) => void;
  descriptionExtra?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-8">
      <FormSection
        title="The role"
        description="What candidates see first on the public job page."
      >
        <Field>
          <FieldLabel htmlFor="title">Job title</FieldLabel>
          <RichTextEditor
            id="title"
            singleLine
            value={values.title}
            onChange={(title) => onChange({ title })}
            placeholder="Senior Marketing Manager"
          />
          <FieldDescription>
            The public link uses a unique id, so companies can share the same
            role title without conflicts.
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="description">Description</FieldLabel>
          {descriptionExtra}
          <RichTextEditor
            id="description"
            value={values.description}
            onChange={(description) => onChange({ description })}
            minHeight="12rem"
            placeholder="Describe the role, team, and impact."
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="department">Department</FieldLabel>
            <RichTextEditor
              id="department"
              singleLine
              value={values.department}
              onChange={(department) => onChange({ department })}
              placeholder="Marketing"
            />
          </Field>
        </div>
      </FormSection>

      <FormSection
        title="Location and type"
        description="Where the work happens and how the role is structured."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="location">Location</FieldLabel>
            <RichTextEditor
              id="location"
              singleLine
              value={values.location}
              onChange={(location) => onChange({ location })}
              placeholder="Bangalore / Remote"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="workplace">Workplace</FieldLabel>
            <Select
              value={values.workplaceType}
              onValueChange={(workplaceType) => onChange({ workplaceType })}
            >
              <SelectTrigger id="workplace" className="w-full">
                <SelectValue placeholder="Select workplace" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="remote">Remote</SelectItem>
                <SelectItem value="hybrid">Hybrid</SelectItem>
                <SelectItem value="on_site">On-site</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="employment-type">Employment type</FieldLabel>
            <Select
              value={values.employmentType}
              onValueChange={(employmentType) => onChange({ employmentType })}
            >
              <SelectTrigger id="employment-type" className="w-full">
                <SelectValue placeholder="Select type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="full_time">Full-time</SelectItem>
                <SelectItem value="part_time">Part-time</SelectItem>
                <SelectItem value="contract">Contract</SelectItem>
                <SelectItem value="internship">Internship</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="deadline">Application deadline</FieldLabel>
            <Input
              id="deadline"
              type="date"
              value={values.applicationDeadline}
              onChange={(e) =>
                onChange({ applicationDeadline: e.target.value })
              }
            />
          </Field>
        </div>
      </FormSection>

      <FormSection
        title="Compensation"
        description="Optional, but candidates notice when this is filled in."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="salaryMin">Salary min</FieldLabel>
            <Input
              id="salaryMin"
              type="number"
              min={0}
              value={values.salaryMin}
              onChange={(e) => onChange({ salaryMin: e.target.value })}
              placeholder="120000"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="salaryMax">Salary max</FieldLabel>
            <Input
              id="salaryMax"
              type="number"
              min={0}
              value={values.salaryMax}
              onChange={(e) => onChange({ salaryMax: e.target.value })}
              placeholder="160000"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="currency">Currency</FieldLabel>
            <Select
              value={values.salaryCurrency}
              onValueChange={(salaryCurrency) => onChange({ salaryCurrency })}
            >
              <SelectTrigger id="currency" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CURRENCY_OPTIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
      </FormSection>

      <FormSection title="Requirements">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="expMin">Min years experience</FieldLabel>
            <Input
              id="expMin"
              type="number"
              min={0}
              value={values.experienceMin}
              onChange={(e) => onChange({ experienceMin: e.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="expMax">Max years experience</FieldLabel>
            <Input
              id="expMax"
              type="number"
              min={0}
              value={values.experienceMax}
              onChange={(e) => onChange({ experienceMax: e.target.value })}
            />
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor="responsibilities">Responsibilities</FieldLabel>
          <RichTextEditor
            id="responsibilities"
            value={values.responsibilities}
            onChange={(responsibilities) => onChange({ responsibilities })}
            minHeight="8rem"
            placeholder="One responsibility per line."
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="qualifications">Qualifications</FieldLabel>
          <RichTextEditor
            id="qualifications"
            value={values.qualifications}
            onChange={(qualifications) => onChange({ qualifications })}
            minHeight="8rem"
            placeholder="One qualification per line."
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="benefits">Benefits</FieldLabel>
          <RichTextEditor
            id="benefits"
            value={values.benefits}
            onChange={(benefits) => onChange({ benefits })}
            minHeight="7rem"
            placeholder="Health insurance, flexible hours, learning stipend…"
          />
        </Field>
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <Label>Custom fields</Label>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                onChange({
                  customFields: [
                    ...values.customFields,
                    { id: crypto.randomUUID(), label: "", value: "" },
                  ],
                })
              }
            >
              Add custom field
            </Button>
          </div>
          <div className="space-y-3">
            {values.customFields.map((field, index) => (
              <div
                key={field.id}
                className="grid gap-2 rounded-[var(--radius-md)] border border-border-default p-3 sm:grid-cols-[1fr_1fr_auto]"
              >
                <Field>
                  <FieldLabel htmlFor={`custom-label-${field.id}`}>Field label</FieldLabel>
                  <RichTextEditor
                    id={`custom-label-${field.id}`}
                    singleLine
                    value={field.label}
                    onChange={(label) =>
                      onChange({
                        customFields: values.customFields.map((item, i) =>
                          i === index ? { ...item, label } : item,
                        ),
                      })
                    }
                    placeholder="e.g. Travel requirement"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`custom-value-${field.id}`}>Value</FieldLabel>
                  <RichTextEditor
                    id={`custom-value-${field.id}`}
                    singleLine
                    value={field.value}
                    onChange={(value) =>
                      onChange({
                        customFields: values.customFields.map((item, i) =>
                          i === index ? { ...item, value } : item,
                        ),
                      })
                    }
                    placeholder="e.g. 20% travel"
                  />
                </Field>
                <div className="flex items-end">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      onChange({
                        customFields: values.customFields.filter(
                          (_, i) => i !== index,
                        ),
                      })
                    }
                  >
                    Remove
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <Label>Structured requirements</Label>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                onChange({
                  requirements: [
                    ...values.requirements,
                    emptyRequirement("required"),
                  ],
                })
              }
            >
              Add requirement
            </Button>
          </div>
          <div className="space-y-3">
            {values.requirements.map((req, index) => (
              <div
                key={req.key}
                className="grid gap-2 rounded-[var(--radius-md)] border border-border-default p-3 sm:grid-cols-[140px_1fr_auto]"
              >
                <Select
                  value={req.type}
                  onValueChange={(value) =>
                    onChange({
                      requirements: values.requirements.map((item, i) =>
                        i === index
                          ? {
                              ...item,
                              type: value as "required" | "preferred",
                            }
                          : item,
                      ),
                    })
                  }
                >
                  <SelectTrigger className="w-full" aria-label="Importance">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="required">Required</SelectItem>
                    <SelectItem value="preferred">Preferred</SelectItem>
                  </SelectContent>
                </Select>
                <RichTextEditor
                  singleLine
                  value={req.label}
                  onChange={(label) =>
                    onChange({
                      requirements: values.requirements.map((item, i) =>
                        i === index ? { ...item, label } : item,
                      ),
                    })
                  }
                  placeholder="e.g. B2B Marketing, 5+ years experience"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    onChange({
                      requirements: values.requirements.filter(
                        (_, i) => i !== index,
                      ),
                    })
                  }
                >
                  Remove
                </Button>
              </div>
            ))}
          </div>
        </div>
      </FormSection>

      <FormSection
        title="Application questions"
        description="These open when someone clicks Apply. You can add up to 10."
      >
        <JobScreeningQuestionsFields
          questions={values.screeningQuestions}
          onChange={(screeningQuestions) => onChange({ screeningQuestions })}
        />
      </FormSection>
    </div>
  );
}
