import { Elysia } from "elysia";
import { auth } from "@/features/auth/server/route";
import { portfolio } from "@/features/portfolio/server/route";
import { profile } from "@/features/profile/server/route";
import { resume } from "@/features/resume/server/route";
import { publicPortfolio } from "@/features/public/server/route";
import { organization } from "@/features/organization/server/route";
import { jobs } from "@/features/jobs/server/route";
import { tasks } from "@/features/tasks/server/route";
import { activity } from "@/features/activity/server/route";
import { overview } from "@/features/overview/server/route";
import { workflows } from "@/features/workflows/server/route";
import { orgIntegrations } from "@/features/integrations/server/route";
import { reports } from "@/features/reports/server/route";
import { applications } from "@/features/applications/server/route";
import { uploads } from "@/features/uploads/server/route";
import { talent } from "@/features/talent/server/route";
import { agentHiring } from "@/features/agent-hiring/server/route";
import { agents } from "@/features/agents/server/route";
import { vouches } from "@/features/vouches/server/route";
import { organizationVerification } from "@/features/verification/server/route";
import { notifications } from "@/features/notifications/server/route";
import { badges } from "@/features/badges/server/route";
import { connectedPortfolio } from "@/features/connected-portfolio/server/route";
import { analytics } from "@/features/analytics/server/route";
import { billing } from "@/features/billing/server/route";
import { orgBilling } from "@/features/billing/server/org-route";
import { admin } from "@/features/admin/server/route";
import { account } from "@/features/profile/server/account-route";
import { contactSales } from "@/features/landing/server/route";
import { generatePortfolio } from "@/features/portfolio/server/generate-route";
import { syntux } from "@/features/portfolio/server/syntux-route";
import { media } from "@/features/uploads/server/media-route";
import { redeem } from "@/features/redeem/server/route";

export const maxDuration = 300;

const app = new Elysia({ prefix: "/api" })
  .use(auth)
  .use(portfolio)
  .use(profile)
  .use(resume)
  .use(publicPortfolio)
  .use(organization)
  .use(jobs)
  .use(tasks)
  .use(activity)
  .use(overview)
  .use(workflows)
  .use(orgIntegrations)
  .use(reports)
  .use(applications)
  .use(uploads)
  .use(talent)
  .use(agentHiring)
  .use(agents)
  .use(vouches)
  .use(organizationVerification)
  .use(notifications)
  .use(badges)
  .use(connectedPortfolio)
  .use(analytics)
  .use(billing)
  .use(orgBilling)
  .use(admin)
  .use(account)
  .use(contactSales)
  .use(generatePortfolio)
  .use(syntux)
  .use(media)
  .use(redeem);

export const GET = app.fetch;
export const POST = app.fetch;
export const PUT = app.fetch;
export const PATCH = app.fetch;
export const DELETE = app.fetch;

export type AppType = typeof app;
