export const MAX_SITE_PROJECTS = 8;

/** Strips anything that could close the parser's untrusted-data block early. */
function neutralizeDelimiters(text: string): string {
  return text.replace(/<<<\s*LIVEFOLIO_RESUME_UNTRUSTED_(?:BEGIN|END)\s*>>>/gi, " ");
}

/**
 * Extra rules for parsing a site. These go in the system prompt, because the parser
 * ignores instructions inside the untrusted text.
 */
export const SITE_PARSER_RULES = [
  "WEBSITE RULES (these take priority over the rules above that ask for ALL information):",
  "- The text below comes from the candidate's portfolio website, not a resume PDF.",
  "- Only structure details about the site's owner. Skip navigation, footers, theme credits and testimonials about other people. Links appear as \"text (https://…)\"; use those exact URLs.",
  `- Keep the main details a hiring team needs: headline, summary, work experience, education, skills, certifications, achievements, and at most ${MAX_SITE_PROJECTS} of their most prominent projects. Keep descriptions short. Skip long archives and lists of minor items.`,
].join("\n");

/** A site's page as resume text. The resume parser fences it off as untrusted data. */
export function buildSiteResumeText(page: { url: string; text: string }): string {
  return neutralizeDelimiters(`PAGE: ${page.url}\n${page.text}`);
}
