import { structureResumeWithAi } from "@/lib/gemini";
import { extractPageText } from "@/features/connected-portfolio/lib/html";
import { buildSiteResumeText, SITE_PARSER_RULES } from "@/features/connected-portfolio/lib/site-text";
import {
  buildSiteProfile,
  siteProfileHasDetails,
  type SiteProfile,
} from "@/features/connected-portfolio/lib/site-profile";
import { fetchPortfolioPage } from "./fetch-page";
import { allowSiteProfileExtraction } from "./rate-limit";

/** About a long resume's worth of text; the parser's output, and so the read time, grows with it. */
const MAX_PAGE_TEXT_CHARS = 12_000;
/** Below this there is nothing worth parsing (an app shell or a splash page). */
const MIN_READABLE_CHARS = 120;
/** Fits inside the API route's 300s limit after the page fetch. */
const AI_TIMEOUT_MS = 240_000;

export type SiteReadResult =
  | { ok: true; profile: SiteProfile }
  | { ok: false; reason: "unreachable" | "no_text" | "rate_limited" | "failed" };

/**
 * Reads the main details from the candidate's connected page and parses them the same
 * way as a resume import. The fetch goes through the SSRF-safe fetcher.
 */
export async function readSiteDetails(siteUrl: string, portfolioId: string): Promise<SiteReadResult> {
  const page = await fetchPortfolioPage(siteUrl);
  if (!page.ok) return { ok: false, reason: "unreachable" };

  const text = extractPageText(page.html, page.finalUrl, MAX_PAGE_TEXT_CHARS);
  if (text.length < MIN_READABLE_CHARS) return { ok: false, reason: "no_text" };

  if (!(await allowSiteProfileExtraction(portfolioId))) return { ok: false, reason: "rate_limited" };

  try {
    const parsed = await structureResumeWithAi(buildSiteResumeText({ url: page.finalUrl, text }), {
      signal: AbortSignal.timeout(AI_TIMEOUT_MS),
      extraRules: SITE_PARSER_RULES,
    });
    const profile = buildSiteProfile(parsed);
    return siteProfileHasDetails(profile) ? { ok: true, profile } : { ok: false, reason: "no_text" };
  } catch (error) {
    console.error("[connected-portfolio.read] parse failed", { portfolioId, error });
    return { ok: false, reason: "failed" };
  }
}
