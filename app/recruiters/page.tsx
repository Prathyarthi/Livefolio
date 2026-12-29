import type { Metadata } from "next";
import { LandingNav } from "@/features/landing/components/landing-nav";
import { PeopleBrands } from "@/features/landing/components/people-brands";
import { RecruiterAgents } from "@/features/landing/components/recruiter-agents";
import { RecruiterBoard } from "@/features/landing/components/recruiter-board";
import { RecruiterHero } from "@/features/landing/components/recruiter-hero";
import { RecruiterHowWeRank } from "@/features/landing/components/recruiter-how-we-rank";
import { RecruiterReferences } from "@/features/landing/components/recruiter-references";
import { RecruiterHowItWorks } from "@/features/landing/components/recruiter-how-it-works";
import { RecruiterDifferentiation } from "@/features/landing/components/recruiter-differentiation";
import { RecruiterWorkflows } from "@/features/landing/components/recruiter-workflows";
import { RecruiterPricing } from "@/features/landing/components/recruiter-pricing";
import { Integrations } from "@/features/landing/components/integrations";
import { RECRUITER_FAQS, RecruiterFAQ } from "@/features/landing/components/recruiter-faq";
import { RecruiterCTA } from "@/features/landing/components/recruiter-cta";
import { StudioShell } from "@/features/landing/components/studio-shell";
import { JsonLd } from "@/components/json-ld";
import { createPageMetadata } from "@/lib/seo";
import {
  getBreadcrumbSchema,
  getOrganizationSchema,
  getRecruiterFaqPageSchema,
  getRecruiterSoftwareApplicationSchema,
} from "@/lib/structured-data";

export const metadata: Metadata = createPageMetadata({
  title: "Hire People for What They Can Do: Ranked Shortlists for Any Role",
  description:
    "Hire people for what they can do, not what they claim. Post a role free and get a ranked shortlist that explains itself.",
  path: "/recruiters",
});

export default function RecruitersLandingPage() {
  return (
    <>
      <JsonLd
        data={[
          getOrganizationSchema(),
          getRecruiterSoftwareApplicationSchema(),
          getRecruiterFaqPageSchema(RECRUITER_FAQS),
          getBreadcrumbSchema([{ name: "For recruiters", path: "/recruiters" }]),
        ]}
      />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-[var(--radius-md)] focus:bg-brand-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      <StudioShell>
        <LandingNav variant="recruiter" layout="pill" />

        <main id="main">
          <RecruiterHero />
          <PeopleBrands />
          <RecruiterHowWeRank />
          <RecruiterReferences />
          <RecruiterHowItWorks />
          <RecruiterBoard />
          <RecruiterWorkflows />
          <RecruiterAgents />
          <RecruiterDifferentiation />
          <RecruiterPricing />
          <Integrations
            title="Proof from the platforms candidates already use"
            description="LinkedIn, GitHub, writing and coding stats sit on the candidate’s Livefolio, so the evidence is one click from the claim."
            footnote="Your own tools connect too. Workflows can post to Slack and send to any webhook."
          />
          <RecruiterFAQ />
          <RecruiterCTA />
        </main>
      </StudioShell>
    </>
  );
}
