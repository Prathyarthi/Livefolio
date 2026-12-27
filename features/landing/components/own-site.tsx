import { OwnSiteStill } from "@/features/landing/components/own-site-still";
import { SectionPoints } from "@/features/landing/components/recruiter-section";
import { StudioHeading, StudioSection } from "@/features/landing/components/studio-shell";

const POINTS = [
  {
    title: "Nothing to rebuild",
    body: "Paste your address. To show it’s yours, link to your Livefolio from it or add one line to its code.",
  },
  {
    title: "It goes where you apply",
    body: "Make it your primary portfolio and recruiters open your site from your applications. Switch back whenever you like.",
  },
  {
    title: "You’ll know who looked",
    body: "See the visits that come through Livefolio, and the company’s name when a recruiter was signed in.",
  },
] as const;

/** Bring your own portfolio: connect a site you already have. */
export function OwnSite() {
  return (
    <StudioSection id="your-site">
      <StudioHeading
        eyebrow="Bring your own portfolio"
        title={
          <>
            You already built your site.{" "}
            <br className="hidden sm:block" />
            Keep it.
          </>
        }
        description="Connect the portfolio you spent all those weekends on, and let it be the first thing recruiters open."
      />
      <figure className="mx-auto mt-10 w-full max-w-[1040px] md:mt-12">
        <OwnSiteStill />
      </figure>
      <SectionPoints points={POINTS} />
    </StudioSection>
  );
}
