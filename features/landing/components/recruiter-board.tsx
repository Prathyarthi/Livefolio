import { RecruiterSection, SectionPoints } from "@/features/landing/components/recruiter-section";
import { RecruiterBoardStill } from "@/features/landing/components/recruiter-team-stills";

const POINTS = [
  {
    title: "Stages in your words",
    body: "Rename them, add your own, and set how many jobs each one should hold.",
  },
  {
    title: "Tasks with a name on them",
    body: "Give each one an owner and a date, and everyone knows what’s theirs.",
  },
  {
    title: "Stuck jobs, called out",
    body: "On Pro and above, reports know how long a stage usually takes you and show the jobs that have sat there far longer.",
  },
] as const;

export function RecruiterBoard() {
  return (
    <RecruiterSection
      id="job-board"
      label="Job board"
      title={
        <>
          “Any update on
          <br />
          the backend role?”
        </>
      }
      body="It’s on the board. Every job sits in its stage with its recruiter, its hiring manager and the candidates still waiting for a first look."
    >
      <figure className="mx-auto w-full max-w-[1040px]">
        <RecruiterBoardStill />
      </figure>
      <SectionPoints points={POINTS} />
    </RecruiterSection>
  );
}
