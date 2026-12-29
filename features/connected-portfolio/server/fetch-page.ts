import { SafeFetchError, safeFetch, type SafeFetchDeps } from "@/lib/safe-fetch";
import { looksLikeBotChallenge } from "@/features/connected-portfolio/lib/html";

const FETCH_TIMEOUT_MS = 12_000;
const FETCH_MAX_BYTES = 2_000_000;
const FETCH_MAX_REDIRECTS = 5;

export type FetchStatus = "ok" | "blocked" | "timeout" | "failed";

export type FetchPageResult =
  | { ok: true; finalUrl: string; html: string }
  | { ok: false; status: Exclude<FetchStatus, "ok">; error: string };

const BLOCKED_HTTP = new Set([401, 403, 407, 429, 451, 999]);

export async function fetchPortfolioPage(
  url: string,
  deps?: SafeFetchDeps,
): Promise<FetchPageResult> {
  try {
    const result = await safeFetch(
      url,
      {
        timeoutMs: FETCH_TIMEOUT_MS,
        maxBytes: FETCH_MAX_BYTES,
        maxRedirects: FETCH_MAX_REDIRECTS,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (compatible; LivefolioBot/1.0; +https://livefolio.me)",
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
          "Accept-Language": "en;q=0.9,*;q=0.5",
        },
      },
      deps,
    );

    if (BLOCKED_HTTP.has(result.status)) {
      return {
        ok: false,
        status: "blocked",
        error: `The site refused our request (HTTP ${result.status}). It may block automated visitors.`,
      };
    }
    if (!result.ok) {
      return {
        ok: false,
        status: "failed",
        error: `The site responded with HTTP ${result.status}.`,
      };
    }
    const contentType = result.headers.get("content-type")?.toLowerCase() ?? "";
    if (contentType && !contentType.includes("html")) {
      return {
        ok: false,
        status: "failed",
        error: "That link is not a web page. Use the link to your portfolio's home page.",
      };
    }
    if (looksLikeBotChallenge(result.body)) {
      return {
        ok: false,
        status: "blocked",
        error: "The site showed a bot check instead of the page, so we could not read it.",
      };
    }
    return { ok: true, finalUrl: result.url, html: result.body };
  } catch (error) {
    if (error instanceof SafeFetchError) {
      switch (error.code) {
        case "TIMEOUT":
          return { ok: false, status: "timeout", error: "The site took too long to respond." };
        case "TOO_LARGE":
          return { ok: false, status: "failed", error: "The page is too large to read." };
        case "REDIRECT":
          return { ok: false, status: "failed", error: "The site redirected too many times." };
        case "BLOCKED_ADDRESS":
        case "INVALID_URL":
          return { ok: false, status: "failed", error: "That link does not point to a public website." };
        default:
          return { ok: false, status: "failed", error: "We could not load the page." };
      }
    }
    console.error("[connected-portfolio.fetch] failed", error);
    return { ok: false, status: "failed", error: "We could not reach the site. Check the link and try again." };
  }
}