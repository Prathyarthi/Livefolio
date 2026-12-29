"use client";

import { useRecruiterStageLook } from "@/features/landing/components/recruiter-stage-look";
import { Button } from "@/features/landing/stageshow/kit/controls/Button";
import { Avatar } from "@/features/landing/stageshow/kit/parts/Avatar";
import { Card } from "@/features/landing/stageshow/kit/parts/Card";
import { Stage } from "@/features/landing/stageshow/kit/stage";
import { Bar, Text, Window } from "@/features/landing/stageshow/kit/window";
import "./recruiter-team-stills.css";

// Two more stills for the recruiters page, in the hero's look.
//
// Board: every open job in the company's own stages. The backend role is the
// one the headline asks about, so it is the only card told in full. The card
// in front is the same company's report on a job that has stopped moving.
//
// Agent: a suggestion on the job page, waiting for an answer. The text it
// would replace straddles the window's left edge, so the contradiction and
// the fix are read together.

type Job = {
  title: string;
  place: string;
  /** Candidates by how far they are: new, in progress, shortlisted. */
  track?: [number, number, number];
  /** Only for the job the headline asks about. */
  focus?: { candidates: string; toReview: string; tasks: string; people: string[] };
};

const COLUMNS: Array<{ name: string; count: number; tone: string; jobs: Job[] }> = [
  {
    name: "Intake",
    count: 2,
    tone: "draft",
    jobs: [
      { title: "Platform engineer", place: "Engineering, Remote" },
      { title: "Recruiter", place: "People, Delhi" },
    ],
  },
  {
    name: "Sourcing",
    count: 3,
    tone: "live",
    jobs: [
      { title: "Data analyst", place: "Growth, Pune", track: [3, 5, 1] },
      { title: "Account executive", place: "Sales, Mumbai", track: [9, 4, 2] },
      { title: "Support lead", place: "Support, Remote" },
    ],
  },
  {
    name: "Interviews",
    count: 2,
    tone: "live",
    jobs: [
      {
        title: "Backend engineer",
        place: "Engineering, Remote",
        track: [6, 22, 10],
        focus: {
          candidates: "38 candidates",
          toReview: "6 to review",
          tasks: "2 tasks",
          people: ["Karan M.", "Asha K."],
        },
      },
      { title: "Product designer", place: "Design, Bangalore" },
    ],
  },
  {
    name: "Offer out",
    count: 1,
    tone: "live",
    jobs: [{ title: "Finance manager", place: "Finance, Mumbai", track: [2, 9, 5] }],
  },
];

function JobCard({ job }: { job: Job }) {
  return (
    <div className="rbs-card" data-focus={job.focus ? "" : undefined}>
      <div className="rbs-card__head">
        <Text className="rbs-card__title">{job.title}</Text>
        <Text className="rbs-card__place">{job.place}</Text>
      </div>
      {job.track ? (
        <span className="rbs-track">
          {job.track.map((n, i) => (
            <span key={i} data-part={i} style={{ flexGrow: n }} />
          ))}
        </span>
      ) : null}
      {job.focus ? (
        <>
          <span className="rbs-card__line">
            <Text>{job.focus.candidates}</Text>
            <Text className="rbs-card__strong">{job.focus.toReview}</Text>
          </span>
          <span className="rbs-card__line">
            <Text>{job.focus.tasks}</Text>
            <span className="rbs-card__people">
              {job.focus.people.map((name) => <Avatar key={name} name={name} size={22} />)}
            </span>
          </span>
        </>
      ) : (
        <span className="rbs-card__line">
          <Bar w={job.track ? 72 : 48} h={6} tone={2} />
          <Avatar plain size={18} />
        </span>
      )}
    </div>
  );
}

export function RecruiterBoardStill() {
  const look = useRecruiterStageLook();
  return (
    <Stage width={1040} height={450} compact={{ below: 640, width: 358, height: 372 }} {...look} className="rbs">
      {(_s, _rect, layout) => {
        const compact = layout === "compact";
        return (
          <>
            <Window title="Jobs" className="rbs-window">
              <div className="rbs-board">
                {(compact ? COLUMNS.slice(2) : COLUMNS).map((column) => (
                  <div key={column.name} className="rbs-column">
                    <span className="rbs-column__head">
                      <span className="rbs-dot" data-tone={column.tone} />
                      <Text className="rbs-column__name">{column.name}</Text>
                      <Text className="rbs-column__count">{String(column.count)}</Text>
                    </span>
                    {column.jobs.map((job) => (
                      <JobCard key={job.title} job={job} />
                    ))}
                  </div>
                ))}
              </div>
            </Window>
            <Card lift pad="medium" gap={compact ? 4 : 6} className="rbs-stuck">
              <Text className="rbs-stuck__label">Stuck in Sourcing</Text>
              <Text className="rbs-stuck__job">Data analyst, 31 days</Text>
              <Text className="rbs-stuck__usual">Usually 9 days</Text>
            </Card>
          </>
        );
      }}
    </Stage>
  );
}

const TABS = ["Overview", "Candidates", "Tasks", "Agents", "Workflows"];

export function RecruiterAgentStill() {
  const look = useRecruiterStageLook();
  return (
    <Stage width={1040} height={410} compact={{ below: 640, width: 358, height: 392 }} {...look} className="ras">
      {(_s, _rect, layout) => {
        const compact = layout === "compact";
        return (
          <>
            <Window title="Backend engineer" className="ras-window">
              {!compact && (
                <div className="ras-tabs">
                  {TABS.map((tab) => (
                    <span key={tab} className="ras-tab" data-active={tab === "Agents" || undefined}>
                      <Text>{tab}</Text>
                    </span>
                  ))}
                </div>
              )}
              <div className="ras-body">
                <div className="ras-run">
                  <Text className="ras-run__agent">Job description reviewer</Text>
                  <Text className="ras-run__summary" wrap>
                    Kubernetes is required in one line and optional in the next. Strong candidates will
                    notice.
                  </Text>
                </div>
                <div className="ras-suggestion">
                  <Text className="ras-suggestion__title">New text for qualifications</Text>
                  <div className="ras-suggestion__text">
                    You know Node and PostgreSQL well, and you have run services in production.
                    Experience with Kubernetes is a plus.
                  </div>
                  <div className="ras-actions">
                    <Button variant="primary" size="large">
                      Use this text
                    </Button>
                    <Button variant="ghost" size="large">
                      Dismiss
                    </Button>
                  </div>
                </div>
              </div>
            </Window>
            {!compact && (
              <Card lift pad="medium" gap={8} className="ras-before">
                <Text className="ras-before__label">Current text</Text>
                <div className="ras-before__text">
                  Must have <mark>5+ years of Kubernetes</mark>. Node, PostgreSQL. Nice to have:{" "}
                  <mark>Kubernetes</mark>.
                </div>
              </Card>
            )}
          </>
        );
      }}
    </Stage>
  );
}
