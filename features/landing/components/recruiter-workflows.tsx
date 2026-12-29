import { RecruiterSection } from "@/features/landing/components/recruiter-section";

/** Each pair reads across as one sentence. All of them can be built today. */
const WORKFLOWS = [
  {
    when: "When someone applies,",
    then: "they get your email right away, and your team sees it in Slack.",
  },
  {
    when: "When a job is created,",
    then: "the recruiter and the hiring manager get their first tasks.",
  },
  {
    when: "When a job closes,",
    then: "the recruiter gets a task to answer everyone who is still waiting.",
  },
  {
    when: "When you say so,",
    then: "an agent reads the job description and leaves its notes on the job.",
  },
] as const;

export function RecruiterWorkflows() {
  return (
    <RecruiterSection
      id="workflows"
      label="Workflows"
      title={
        <>
          Someone applies at 11 pm.
          <br />
          They hear back at 11 pm.
        </>
      }
      body="Decide once what should happen, and it happens every time. Start from a template or build your own, step by step."
    >
      <ul className="mx-auto max-w-[60rem] divide-y divide-border-default border-y border-border-default">
        {WORKFLOWS.map(({ when, then }) => (
          <li
            key={when}
            className="grid gap-x-8 gap-y-1 px-1 py-5 text-xl leading-snug tracking-[-0.02em] sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:py-6"
          >
            <span className="font-semibold text-text-primary">{when}</span>{" "}
            <span className="text-text-secondary">{then}</span>
          </li>
        ))}
      </ul>
      <p className="mx-auto mt-6 max-w-[60rem] px-1 text-base leading-relaxed text-text-secondary">
        Steps can also move the job, set its priority, assign someone or call a webhook. Every run is
        listed on the job, with what it did. Workflows are on Pro and Business.
      </p>
    </RecruiterSection>
  );
}
