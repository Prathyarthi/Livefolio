import { RecruiterSection, SectionPoints } from "@/features/landing/components/recruiter-section";
import { RecruiterAgentStill } from "@/features/landing/components/recruiter-team-stills";

const AGENTS = [
  {
    title: "Job description reviewer",
    body: "Catches the requirement that contradicts the one above it, before a good candidate does.",
  },
  {
    title: "Follow-up helper",
    body: "Finds candidates who have waited more than five days and drafts the nudge to whoever can move them on.",
  },
  {
    title: "Recruitment insights",
    body: "Goes through a whole workspace and tells you what to unblock first.",
  },
] as const;

export function RecruiterAgents() {
  return (
    <RecruiterSection
      id="agents"
      label="Agents"
      title={
        <>
          It read your job post.
          <br />
          It has notes.
        </>
      }
      body="Agents come back with suggestions: better wording, a task, a message to copy. Nothing changes until you accept one."
    >
      <figure className="mx-auto w-full max-w-[1040px]">
        <RecruiterAgentStill />
      </figure>
      <SectionPoints points={AGENTS} />
      <p className="mx-auto mt-8 max-w-[60rem] border-t border-border-default px-1 pt-6 text-base leading-relaxed text-text-secondary">
        Need a different one? Write its instructions the way you’d brief a new colleague, then choose
        what it can read and what it can suggest. Agents never see candidates’ contact details, never
        send a message and never reject anyone. Agents are on Pro and Business.
      </p>
    </RecruiterSection>
  );
}
