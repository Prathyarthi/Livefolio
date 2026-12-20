import { randomBytes } from "node:crypto";
import { findTags } from "./html";

export const VERIFICATION_META_NAME = "livefolio-site-verification";

export type VerificationMethod = "meta" | "link";

export function createVerificationToken(): string {
  return `lf-${randomBytes(12).toString("hex")}`;
}

export function verificationMetaTag(token: string): string {
  return `<meta name="${VERIFICATION_META_NAME}" content="${token}" />`;
}

export function hasVerificationMeta(html: string, token: string): boolean {
  if (!token) return false;
  return findTags(html, "meta").some(
    (m) =>
      (m.name ?? m.property ?? "").toLowerCase() === VERIFICATION_META_NAME
      && (m.content ?? "").trim() === token,
  );
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Profile references that prove a link back, e.g. `jane.livefolio.me`.
 * Built from absolute profile URLs; scheme and trailing slash are ignored.
 */
export function profileLinkPatterns(profileUrls: string[]): RegExp[] {
  return profileUrls
    .map((raw) => {
      try {
        const url = new URL(raw);
        const host = url.host.toLowerCase().replace(/^www\./, "");
        const path = url.pathname.replace(/\/+$/, "");
        return new RegExp(
          `(^|[^a-z0-9.-])(www\\.)?${escapeRegExp(host)}${escapeRegExp(path)}(?=$|[/?#"'\\s<>)\\]])`,
          "i",
        );
      } catch {
        return null;
      }
    })
    .filter((re): re is RegExp => re !== null);
}

/**
 * True when an anchor or link element points at the user's Livefolio profile. Sites that
 * render with client-side JSON (Behance, Notion) are covered by also checking embedded
 * href values in the raw markup.
 */
export function hasProfileLink(html: string, profileUrls: string[]): boolean {
  const patterns = profileLinkPatterns(profileUrls);
  if (patterns.length === 0) return false;
  const hrefs = [...findTags(html, "a"), ...findTags(html, "link")]
    .map((tag) => tag.href ?? "")
    .filter(Boolean);
  const unescaped = html.replace(/\\\//g, "/").replace(/\\u002f/gi, "/");
  const embedded = Array.from(
    unescaped.matchAll(/"(?:href|url|link|website|websiteUrl)"\s*:\s*"([^"]{1,2048})"/gi),
    (m) => m[1]!,
  );
  return [...hrefs, ...embedded].some((href) =>
    patterns.some((re) => re.test(href.trim())),
  );
}

export function detectOwnershipProof(
  html: string,
  input: { token: string; profileUrls: string[] },
): VerificationMethod | null {
  if (hasVerificationMeta(html, input.token)) return "meta";
  if (hasProfileLink(html, input.profileUrls)) return "link";
  return null;
}
