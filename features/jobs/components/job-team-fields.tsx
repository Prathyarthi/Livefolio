"use client";

import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { JobStage, Person } from "@/features/jobs/api/use-job-board";
import {
  PRIORITY_LABELS,
  PersonAvatar,
  PriorityIcon,
  StatusDot,
} from "@/features/jobs/components/job-bits";
import { JOB_PRIORITIES, type JobPriority } from "@/features/jobs/lib/stages";

export type JobTeamValues = {
  stageId: string | null;
  priority: JobPriority;
  recruiterId: string | null;
  hiringManagerId: string | null;
};

const NOBODY = "__nobody";

function PersonSelect({
  id,
  label,
  people,
  value,
  onChange,
}: {
  id: string;
  label: string;
  people: readonly Person[];
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={value ?? NOBODY}
        onValueChange={(next) => onChange(next === NOBODY ? null : next)}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NOBODY}>Nobody yet</SelectItem>
          {people.map((person) => (
            <SelectItem key={person.id} value={person.id}>
              <PersonAvatar person={person} />
              {person.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Internal details: who runs the job and where it is. Never shown publicly. */
export function JobTeamFields({
  values,
  stages,
  people,
  stageLabel = "Stage",
  onChange,
}: {
  values: JobTeamValues;
  /** Leave empty to hide the stage field. */
  stages: readonly JobStage[];
  people: readonly Person[];
  stageLabel?: string;
  onChange: (changes: Partial<JobTeamValues>) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <PersonSelect
        id="job-recruiter"
        label="Recruiter"
        people={people}
        value={values.recruiterId}
        onChange={(recruiterId) => onChange({ recruiterId })}
      />
      <PersonSelect
        id="job-hiring-manager"
        label="Hiring manager"
        people={people}
        value={values.hiringManagerId}
        onChange={(hiringManagerId) => onChange({ hiringManagerId })}
      />
      <div className="grid min-w-0 gap-2">
        <Label htmlFor="job-priority">Priority</Label>
        <Select
          value={values.priority}
          onValueChange={(next) => onChange({ priority: next as JobPriority })}
        >
          <SelectTrigger id="job-priority" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {JOB_PRIORITIES.map((priority) => (
              <SelectItem key={priority} value={priority}>
                <PriorityIcon priority={priority} />
                {PRIORITY_LABELS[priority]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {stages.length > 0 ? (
        <div className="grid min-w-0 gap-2">
          <Label htmlFor="job-stage">{stageLabel}</Label>
          <Select
            value={values.stageId ?? stages[0].id}
            onValueChange={(stageId) => onChange({ stageId })}
          >
            <SelectTrigger id="job-stage" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {stages.map((stage) => (
                <SelectItem key={stage.id} value={stage.id}>
                  <StatusDot status={stage.category} />
                  {stage.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}
    </div>
  );
}
