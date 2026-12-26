"use client";

import { useId } from "react";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Badge } from "@/components/ui/badge";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  EXPERIENCE_BANDS,
  type FacetBucket,
  type SearchFacets,
} from "@/features/search/lib/facets";
import { PROOF_LABELS, isProofKind, type ProofKind } from "@/features/search/lib/proof";
import type { SearchSort } from "@/features/search/lib/query";

export type FacetKind = "skill" | "location" | "experience" | "proof";

export type ActiveRefiners = {
  skill?: string;
  location?: string;
  experience?: string;
  proof?: ProofKind;
};

export function experienceBandRange(id: string | undefined): {
  minExperience?: number;
  maxExperience?: number;
} {
  const band = EXPERIENCE_BANDS.find((b) => b.id === id);
  if (!band) return {};
  return {
    minExperience: band.min,
    maxExperience: band.max ?? undefined,
  };
}

export function SortToggle({
  value,
  onChange,
}: {
  value: SearchSort;
  onChange: (value: SearchSort) => void;
}) {
  return (
    <ToggleGroup
      type="single"
      size="sm"
      variant="outline"
      value={value}
      onValueChange={(next) => {
        if (next) onChange(next as SearchSort);
      }}
      aria-label="Sort results"
    >
      <ToggleGroupItem value="relevance">Best match</ToggleGroupItem>
      <ToggleGroupItem value="recent">Most recent</ToggleGroupItem>
    </ToggleGroup>
  );
}

export function ReferencesToggle({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  const id = useId();
  return (
    <Field
      orientation="horizontal"
      className="w-auto gap-2 px-1.5"
      title="Use named reference stories when matching and ranking"
    >
      <Switch id={id} size="sm" checked={checked} onCheckedChange={onChange} />
      <FieldLabel htmlFor={id} className="font-normal whitespace-nowrap text-text-secondary">
        Include references
      </FieldLabel>
    </Field>
  );
}

export function ProofBadges({ proof }: { proof: string[] }) {
  const kinds = proof.filter(isProofKind);
  if (kinds.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {kinds.map((kind) => (
        <Badge key={kind} variant="outline">
          {PROOF_LABELS[kind]}
        </Badge>
      ))}
    </div>
  );
}

const GROUPS: Array<{ kind: FacetKind; key: keyof SearchFacets; label: string }> = [
  { kind: "proof", key: "proof", label: "Proof of work" },
  { kind: "skill", key: "skills", label: "Skills" },
  { kind: "experience", key: "experience", label: "Experience" },
  { kind: "location", key: "locations", label: "Location" },
];

function isActive(kind: FacetKind, bucket: FacetBucket, active: ActiveRefiners) {
  const current = active[kind];
  if (!current) return false;
  if (kind === "experience" || kind === "proof") return current === bucket.id;
  return current.toLowerCase() === bucket.id || current.toLowerCase() === bucket.label.toLowerCase();
}

/** Clickable counts over the current result set; clicking an active chip clears it. */
export function FacetPanel({
  facets,
  active,
  onSelect,
}: {
  facets: SearchFacets | undefined;
  active: ActiveRefiners;
  onSelect: (kind: FacetKind, bucket: FacetBucket | null) => void;
}) {
  if (!facets) return null;
  const groups = GROUPS.filter(({ key }) => facets[key].length > 0);
  if (groups.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      {groups.map(({ kind, key, label }) => (
        <div key={kind} className="flex items-start gap-1.5">
          <span className="w-28 shrink-0 pt-1 text-[13px] text-text-secondary">{label}</span>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={1.5}
            value={facets[key].find((bucket) => isActive(kind, bucket, active))?.id ?? ""}
            onValueChange={(id) =>
              onSelect(kind, facets[key].find((bucket) => bucket.id === id) ?? null)
            }
            aria-label={label}
            className="min-w-0 flex-1 flex-wrap"
          >
            {facets[key].map((bucket) => (
              <ToggleGroupItem
                key={bucket.id}
                value={bucket.id}
                className="h-7 gap-1 px-2 text-[13px] font-normal shadow-none"
              >
                {bucket.label}
                <span className="text-text-muted">{bucket.count}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      ))}
    </div>
  );
}
