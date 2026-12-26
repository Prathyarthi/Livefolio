"use client";

import { useEffect, useRef, useState } from "react";
import { ListFilter, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import type { JobStage, Person } from "@/features/jobs/api/use-job-board";
import {
  PRIORITY_LABELS,
  PersonAvatar,
  PriorityIcon,
  StatusDot,
} from "@/features/jobs/components/job-bits";
import { JOB_STATUS_LABELS } from "@/features/jobs/constants/labels";
import {
  QUIET_JOB_DAYS,
  UNASSIGNED,
  activeFilterCount,
  type JobFilters,
} from "@/features/jobs/lib/job-filters";
import type { JobFieldDef } from "@/features/jobs/lib/job-fields";
import { JOB_PRIORITIES } from "@/features/jobs/lib/stages";

type SetFilters = (changes: Partial<JobFilters>) => void;

const NO_FILTERS: Partial<JobFilters> = {
  stages: [],
  statuses: [],
  priorities: [],
  recruiter: null,
  hiringManager: null,
  department: null,
  field: null,
  quiet: false,
};

function toggled(values: string[], value: string, on: boolean) {
  return on ? [...values, value] : values.filter((item) => item !== value);
}

export function JobSearchInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [text, setText] = useState(value);
  const [synced, setSynced] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The URL can change without typing: the filters were cleared, or a link was followed.
  if (synced !== value) {
    setSynced(value);
    if (text.trim() !== value) setText(value);
  }
  useEffect(() => () => clearTimeout(timer.current), []);

  function change(next: string) {
    setText(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onChange(next), 250);
  }

  return (
    <InputGroup className="h-9 w-full sm:w-64">
      <InputGroupAddon>
        <Search aria-hidden />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        value={text}
        onChange={(event) => change(event.target.value)}
        placeholder="Filter by title or location"
        aria-label="Filter jobs by title, department or location"
      />
    </InputGroup>
  );
}

function PersonItems({
  people,
  value,
  onChange,
}: {
  people: readonly Person[];
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  return (
    <>
      <DropdownMenuCheckboxItem
        checked={value === UNASSIGNED}
        onCheckedChange={(on) => onChange(on ? UNASSIGNED : null)}
      >
        Nobody assigned
      </DropdownMenuCheckboxItem>
      <DropdownMenuSeparator />
      {people.map((person) => (
        <DropdownMenuCheckboxItem
          key={person.id}
          checked={value === person.id}
          onCheckedChange={(on) => onChange(on ? person.id : null)}
        >
          <PersonAvatar person={person} />
          <span className="truncate">{person.name}</span>
        </DropdownMenuCheckboxItem>
      ))}
    </>
  );
}

export function JobFilterMenu({
  filters,
  stages,
  departments,
  fields,
  people,
  onChange,
}: {
  filters: JobFilters;
  stages: readonly JobStage[];
  departments: readonly string[];
  fields: readonly JobFieldDef[];
  people: readonly Person[];
  onChange: SetFilters;
}) {
  const count = activeFilterCount(filters);
  // Keeps the menu open while several values are ticked.
  const stayOpen = (event: Event) => event.preventDefault();
  const listClass = "max-h-80 max-w-64 overflow-y-auto";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="font-sans">
          <ListFilter aria-hidden />
          Filter
          {count > 0 ? <span className="tabular-nums">({count})</span> : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-48">
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Stage</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className={listClass}>
            {stages.map((stage) => (
              <DropdownMenuCheckboxItem
                key={stage.id}
                checked={filters.stages.includes(stage.id)}
                onSelect={stayOpen}
                onCheckedChange={(on) =>
                  onChange({ stages: toggled(filters.stages, stage.id, on) })
                }
              >
                <StatusDot status={stage.category} />
                {stage.name}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Priority</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className={listClass}>
            {JOB_PRIORITIES.map((priority) => (
              <DropdownMenuCheckboxItem
                key={priority}
                checked={filters.priorities.includes(priority)}
                onSelect={stayOpen}
                onCheckedChange={(on) =>
                  onChange({ priorities: toggled(filters.priorities, priority, on) })
                }
              >
                <PriorityIcon priority={priority} />
                {PRIORITY_LABELS[priority]}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Recruiter</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className={listClass}>
            <PersonItems
              people={people}
              value={filters.recruiter}
              onChange={(recruiter) => onChange({ recruiter })}
            />
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Hiring manager</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className={listClass}>
            <PersonItems
              people={people}
              value={filters.hiringManager}
              onChange={(hiringManager) => onChange({ hiringManager })}
            />
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        {departments.length > 0 ? (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Department</DropdownMenuSubTrigger>
            <DropdownMenuSubContent className={listClass}>
              {departments.map((department) => (
                <DropdownMenuCheckboxItem
                  key={department}
                  checked={filters.department === department}
                  onCheckedChange={(on) => onChange({ department: on ? department : null })}
                >
                  <span className="truncate">{department}</span>
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ) : null}
        {fields
          .filter((field) => field.type === "choice" || field.type === "yes_no")
          .map((field) => (
            <DropdownMenuSub key={field.id}>
              <DropdownMenuSubTrigger className="max-w-64">
                <span className="truncate">{field.label}</span>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className={listClass}>
                {(field.type === "yes_no" ? ["Yes", "No"] : field.options).map((value) => (
                  <DropdownMenuCheckboxItem
                    key={value}
                    checked={filters.field?.id === field.id && filters.field.value === value}
                    onCheckedChange={(on) =>
                      onChange({ field: on ? { id: field.id, value } : null })
                    }
                  >
                    <span className="truncate">{value}</span>
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ))}
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem
          checked={filters.quiet}
          onCheckedChange={(quiet) => onChange({ quiet })}
        >
          No activity in {QUIET_JOB_DAYS} days
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** What is narrowing the view right now, each removable. */
export function JobFilterChips({
  filters,
  stages,
  fields,
  people,
  onChange,
}: {
  filters: JobFilters;
  stages: readonly JobStage[];
  fields: readonly JobFieldDef[];
  people: readonly Person[];
  onChange: SetFilters;
}) {
  const stageName = new Map(stages.map((stage) => [stage.id, stage.name]));
  const personName = (id: string) =>
    id === UNASSIGNED
      ? "nobody"
      : (people.find((person) => person.id === id)?.name ??
        (people.length === 0 ? "…" : "someone who left"));
  const chips: Array<{ key: string; label: string; clear: Partial<JobFilters> }> = [];
  if (filters.stages.length) {
    const names = filters.stages.map((id) => stageName.get(id) ?? "Unknown");
    chips.push({ key: "stage", label: `Stage: ${names.join(", ")}`, clear: { stages: [] } });
  }
  if (filters.statuses.length) {
    const names = filters.statuses.map((status) => JOB_STATUS_LABELS[status]);
    chips.push({ key: "status", label: `Status: ${names.join(", ")}`, clear: { statuses: [] } });
  }
  if (filters.priorities.length) {
    const names = JOB_PRIORITIES.filter((priority) =>
      filters.priorities.includes(priority),
    ).map((priority) => PRIORITY_LABELS[priority]);
    chips.push({
      key: "priority",
      label: `Priority: ${names.join(", ")}`,
      clear: { priorities: [] },
    });
  }
  if (filters.recruiter) {
    chips.push({
      key: "recruiter",
      label: `Recruiter: ${personName(filters.recruiter)}`,
      clear: { recruiter: null },
    });
  }
  if (filters.hiringManager) {
    chips.push({
      key: "manager",
      label: `Hiring manager: ${personName(filters.hiringManager)}`,
      clear: { hiringManager: null },
    });
  }
  if (filters.department) {
    chips.push({
      key: "department",
      label: `Department: ${filters.department}`,
      clear: { department: null },
    });
  }
  if (filters.field) {
    const { id, value } = filters.field;
    const name = fields.find((field) => field.id === id)?.label ?? "Field";
    chips.push({ key: "field", label: `${name}: ${value}`, clear: { field: null } });
  }
  if (filters.quiet) {
    chips.push({
      key: "quiet",
      label: `No activity in ${QUIET_JOB_DAYS} days`,
      clear: { quiet: false },
    });
  }
  if (chips.length === 0) return null;
  return (
    <ul className="flex flex-wrap items-center gap-1.5" aria-label="Active filters">
      {chips.map((chip) => (
        <li key={chip.key} className="min-w-0">
          <Button
            variant="outline"
            size="xs"
            className="max-w-full"
            onClick={() => onChange(chip.clear)}
            aria-label={`Remove filter ${chip.label}`}
          >
            <span className="truncate">{chip.label}</span>
            <X data-icon="inline-end" aria-hidden />
          </Button>
        </li>
      ))}
      <li>
        <Button
          variant="ghost"
          size="xs"
          onClick={() => onChange(NO_FILTERS)}
        >
          Clear all
        </Button>
      </li>
    </ul>
  );
}
