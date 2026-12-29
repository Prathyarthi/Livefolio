"use client";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { BRIEF_MAX, BRIEF_MIN } from "@/features/agent-hiring/lib/brief";

const EXAMPLES = [
  "Need someone to fix our onboarding drop-off. Remote, mid-level product engineer.",
  "Hiring a designer who has shipped a real product, not just mockups.",
  "Looking for a backend engineer with Node and Postgres, 4+ years, hybrid in Bangalore.",
];

export function AgentBriefPanel({
  brief,
  onBrief,
  onDraft,
  drafting,
  disabled,
  locked,
  canStartOver,
  onStartOver,
}: {
  brief: string;
  onBrief: (value: string) => void;
  onDraft: () => void;
  drafting: boolean;
  disabled: boolean;
  locked: boolean;
  canStartOver: boolean;
  onStartOver: () => void;
}) {
  const tooShort = brief.trim().length < BRIEF_MIN;

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
      <div className="space-y-1">
        <Label htmlFor="brief">Tell the agent who you need</Label>
        <p className="text-body-sm text-text-secondary">
          Describe the problem, seniority, and constraints in plain words. The agent turns that into a job you can edit.
        </p>
      </div>
      <Textarea
        id="brief"
        rows={5}
        value={brief}
        maxLength={BRIEF_MAX}
        onChange={(e) => onBrief(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !disabled && !locked && !tooShort && !drafting) {
            e.preventDefault();
            onDraft();
          }
        }}
        placeholder="e.g. Need someone to fix our onboarding drop-off. Remote, mid-level."
        disabled={disabled || locked}
      />
      {!locked ? (
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              disabled={disabled || drafting}
              onClick={() => onBrief(example)}
              className="rounded-full border border-border-default px-3 py-1 text-left text-xs text-text-secondary transition-colors hover:bg-surface-base hover:text-text-primary disabled:opacity-45"
            >
              {example}
            </button>
          ))}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={onDraft} disabled={disabled || locked || drafting || tooShort}>
          {drafting ? "Drafting…" : locked ? "Job saved" : "Draft the job"}
        </Button>
        {canStartOver ? (
          <Button variant="ghost" onClick={onStartOver}>
            Start a new search
          </Button>
        ) : null}
        <p className="text-xs text-text-muted">
          {locked
            ? "Start a new search if you want to change the brief."
            : tooShort
              ? `Write at least ${BRIEF_MIN} characters to draft the job.`
              : "Press Command or Control + Enter to draft"}
        </p>
      </div>
    </CardContent>
    </Card>
  );
}
