"use client";

import Link from "next/link";
import { useState } from "react";
import { Copy, ExternalLink, Lock, Mail } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { jobPath, orgPath } from "@/features/organization/lib/paths";
import { ProofBadges, ReferencesToggle } from "@/features/search/components/search-refiners";
import { NamedReferences } from "@/features/vouches/components/named-references";
import { candidateKey, type ShortlistCandidate } from "@/features/agent-hiring/lib/shortlist";
import type { ShortlistResponse } from "@/features/agent-hiring/api/use-agent-hiring";
import type { AgentInvite, AgentJobRef } from "@/features/agent-hiring/lib/session";

function metaLine(candidate: ShortlistCandidate) {
  return [
    candidate.location,
    candidate.yearsExperience != null ? `${candidate.yearsExperience}+ yrs` : null,
    candidate.recentRole
      ? `${candidate.recentRole.role} · ${candidate.recentRole.company}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function CandidateCard({
  candidate,
  rank,
  selected,
  invite,
  job,
  orgSlug,
  sending,
  onSelect,
  onInviteChange,
  onSend,
}: {
  candidate: ShortlistCandidate;
  rank: number;
  selected: boolean;
  invite?: AgentInvite;
  job: AgentJobRef;
  orgSlug: string;
  sending: boolean;
  onSelect: (value: boolean) => void;
  onInviteChange: (invite: AgentInvite) => void;
  onSend: () => void;
}) {
  const [open, setOpen] = useState(false);
  const vouches = candidate.vouches ?? [];
  const portfolioUrl = candidate.portfolioSiteUrl || candidate.livefolioUrl;
  const portfolioName = candidate.portfolioSiteUrl ? "portfolio" : "Livefolio";

  return (
    <li className="space-y-3 rounded-[var(--radius-md)] border border-border-default p-3 md:p-4">
      <div className="flex items-start gap-3">
        <Checkbox
          checked={selected}
          onCheckedChange={(v) => onSelect(v === true)}
          aria-label={`Select ${candidate.name}`}
          className="mt-2"
        />
        <Avatar className="size-10">
          <AvatarImage src={candidate.avatarUrl ?? undefined} alt="" />
          <AvatarFallback>{(candidate.name || "?").slice(0, 1).toUpperCase()}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs tabular-nums text-text-muted">#{rank}</span>
                <span className="font-medium text-text-primary">{candidate.name}</span>
                <Badge variant={candidate.source === "applicant" ? "default" : "secondary"}>
                  {candidate.label}
                </Badge>
              </div>
              {candidate.headline ? (
                <p className="text-body-sm text-text-secondary">{candidate.headline}</p>
              ) : null}
              {metaLine(candidate) ? (
                <p className="text-body-sm text-text-muted">{metaLine(candidate)}</p>
              ) : null}
            </div>
            <div className="text-right">
              <p className="text-xl font-semibold tabular-nums text-text-primary">{candidate.score}</p>
              <p className="text-xs text-text-muted">of 100</p>
            </div>
          </div>
          {candidate.skills && candidate.skills.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {candidate.skills.slice(0, 6).map((skill) => (
                <span
                  key={skill}
                  className="rounded-[var(--radius-sm)] bg-surface-base px-2 py-0.5 text-xs text-text-secondary"
                >
                  {skill}
                </span>
              ))}
            </div>
          ) : null}
          <ProofBadges proof={candidate.proof} />
          {candidate.reasons.length > 0 ? (
            <ul className="space-y-0.5 text-body-sm text-text-secondary">
              {candidate.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          ) : null}
          <div className="flex flex-wrap gap-3 text-xs">
            <button
              type="button"
              className="underline"
              onClick={() => setOpen((value) => !value)}
            >
              {open ? "Hide details" : "Why this person"}
            </button>
            {candidate.source === "applicant" && candidate.appliedJobId ? (
              <Link
                className="underline"
                href={jobPath(orgSlug, candidate.appliedJobId, "applicants", candidate.ref)}
              >
                View application
              </Link>
            ) : null}
            {portfolioUrl ? (
              <a className="underline" href={portfolioUrl} target="_blank" rel="noreferrer">
                View {portfolioName}
              </a>
            ) : null}
          </div>
          {open ? (
            <div className="space-y-3 rounded-[var(--radius-md)] bg-surface-base p-3">
              {candidate.projectHighlights && candidate.projectHighlights.length > 0 ? (
                <div>
                  <p className="text-xs text-text-muted">Projects</p>
                  <p className="text-body-sm text-text-secondary">
                    {candidate.projectHighlights.join(" · ")}
                  </p>
                </div>
              ) : (
                <p className="text-body-sm text-text-secondary">
                  Open the {portfolioName} to inspect projects, experience, and shipped work.
                </p>
              )}
              {vouches.length > 0 ? (
                <NamedReferences
                  vouches={vouches}
                  title={`${vouches.length} named ${vouches.length === 1 ? "reference" : "references"}`}
                  description="Visible to hiring teams only."
                />
              ) : (
                <p className="text-body-sm text-text-muted">No completed references yet.</p>
              )}
              {portfolioUrl ? (
                <Button size="sm" variant="outline" asChild>
                  <a href={portfolioUrl} target="_blank" rel="noreferrer">
                    <ExternalLink className="size-3.5" />
                    Open {portfolioName}
                  </a>
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      {selected && invite ? (
        <div className="space-y-2 border-t border-border-default pt-3">
          <p className="text-body-sm text-text-secondary">
            Invite draft. Edit it, then send or copy. Nothing is sent until you choose Send.
          </p>
          <Input
            aria-label={`Subject for ${candidate.name}`}
            value={invite.subject}
            onChange={(e) => onInviteChange({ ...invite, subject: e.target.value })}
          />
          <Textarea
            aria-label={`Message for ${candidate.name}`}
            rows={8}
            value={invite.body}
            onChange={(e) => onInviteChange({ ...invite, body: e.target.value })}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={onSend}
              disabled={Boolean(invite.sent) || sending || job.status !== "published"}
            >
              <Mail className="size-4" />
              {invite.sent ? "Sent" : sending ? "Sending…" : "Send"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                await navigator.clipboard.writeText(`${invite.subject}\n\n${invite.body}`);
                toast.success("Copied");
              }}
            >
              <Copy className="size-4" /> Copy
            </Button>
            {invite.sent ? (
              <span className="self-center text-xs text-text-secondary">
                This invite has already been sent.
              </span>
            ) : job.status !== "published" ? (
              <span className="self-center text-xs text-text-secondary">
                Send is off until the job is published, so the apply link works. Use Publish job above, or copy the invite.
              </span>
            ) : sending ? (
              <span className="self-center text-xs text-text-secondary">
                Sending this invite.
              </span>
            ) : null}
          </div>
        </div>
      ) : null}
    </li>
  );
}

export function AgentShortlistPanel({
  result,
  job,
  orgSlug,
  selected,
  invites,
  includeReferences,
  searching,
  sending,
  searchError,
  onToggleReferences,
  onRerun,
  onSelect,
  onInviteChange,
  onSend,
}: {
  result: ShortlistResponse;
  job: AgentJobRef;
  orgSlug: string;
  selected: Record<string, boolean>;
  invites: Record<string, AgentInvite>;
  includeReferences: boolean;
  searching: boolean;
  sending: boolean;
  searchError: string | null;
  onToggleReferences: (value: boolean) => void;
  onRerun: () => void;
  onSelect: (candidate: ShortlistCandidate, value: boolean) => void;
  onInviteChange: (candidate: ShortlistCandidate, invite: AgentInvite) => void;
  onSend: (candidate: ShortlistCandidate) => void;
}) {
  const selectedCount = Object.values(selected).filter(Boolean).length;
  const applicantCount = result.candidates.filter((c) => c.source === "applicant").length;
  const sourcedCount = result.candidates.filter((c) => c.source === "sourced").length;

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="font-medium text-text-primary">Shortlist</p>
          <p className="text-body-sm text-text-secondary">
            {result.candidates.length > 0
              ? `Ranked ${result.candidates.length} people for this role. Each score is 0–100, with the work and reasons behind it.`
              : result.talentSearch
                ? "No one matched this role closely enough to recommend."
                : "Talent search is on Pro and above. Applicants to this job still show here."}
          </p>
          {result.candidates.length > 0 ? (
            <p className="text-xs text-text-muted">
              {applicantCount} applied · {sourcedCount} opted in to be found
              {selectedCount ? ` · ${selectedCount} selected` : ""}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ReferencesToggle checked={includeReferences} onChange={onToggleReferences} />
          <Button size="sm" variant="outline" onClick={onRerun} disabled={searching}>
            {searching ? "Searching…" : "Refresh"}
          </Button>
        </div>
      </div>

      {searchError ? (
        <Alert variant="destructive">
          <AlertTitle>Could not refresh the shortlist</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{searchError}</span>
            <Button size="sm" variant="outline" onClick={onRerun}>
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {!result.talentSearch ? (
        <Alert>
          <Lock className="size-4" />
          <AlertTitle>Sourcing people who opted in is on Pro and above</AlertTitle>
          <AlertDescription>
            Ranking, applicants, and invites for people who already applied stay available.{" "}
            <Link className="underline" href={`/company/${orgSlug}/billing`}>
              Upgrade in Billing
            </Link>{" "}
            to search opted-in talent.
          </AlertDescription>
        </Alert>
      ) : null}

      {result.talentSearch && result.candidates.length === 0 ? (
        <div className="rounded-[var(--radius-md)] border border-dashed border-border-default px-4 py-8 text-center">
          <p className="font-medium text-text-primary">No close matches yet</p>
          <p className="mt-1 text-body-sm text-text-secondary">
            Try widening the requirements, or search talent directly if you already know the skills.
          </p>
          <Button className="mt-4" variant="outline" asChild>
            <Link href={`${orgPath(orgSlug, "talent")}?jobId=${encodeURIComponent(job.id)}`}>
              Open talent search
            </Link>
          </Button>
        </div>
      ) : null}

      <ul className="space-y-3">
        {result.candidates.map((candidate, index) => {
          const key = candidateKey(candidate);
          return (
            <CandidateCard
              key={key}
              candidate={candidate}
              rank={index + 1}
              selected={Boolean(selected[key])}
              invite={invites[key]}
              job={job}
              orgSlug={orgSlug}
              sending={sending}
              onSelect={(value) => onSelect(candidate, value)}
              onInviteChange={(invite) => onInviteChange(candidate, invite)}
              onSend={() => onSend(candidate)}
            />
          );
        })}
      </ul>
    </CardContent>
    </Card>
  );
}
