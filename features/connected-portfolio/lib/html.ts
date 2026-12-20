import { load } from "cheerio";

const MAX_TITLE_CHARS = 200;
const MAX_DESCRIPTION_CHARS = 600;

export type ParsedPortfolioPage = {
  title: string | null;
  description: string | null;
  previewImageUrl: string | null;
  faviconUrl: string | null;
};

function collapse(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

type Page = ReturnType<typeof load>;

function attributesOf($: Page, selector: string): Array<Record<string, string>> {
  return $(selector)
    .toArray()
    .map((element) => ("attribs" in element ? { ...element.attribs } : {}));
}

/** Attributes (lower-cased names, decoded values) of every `<tagName>` element in the page. */
export function findTags(html: string, tagName: string): Array<Record<string, string>> {
  return attributesOf(load(html), tagName);
}

function metaContent(metas: Array<Record<string, string>>, keys: string[]): string | null {
  for (const key of keys) {
    const found = metas.find(
      (m) => (m.property ?? m.name ?? "").toLowerCase() === key && m.content?.trim(),
    );
    if (found) return collapse(found.content!);
  }
  return null;
}

function absoluteHttpsUrl(value: string | null | undefined, base: string): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim(), base);
    if (url.protocol === "http:") url.protocol = "https:";
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.toString().slice(0, 2048);
  } catch {
    return null;
  }
}

const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;

function externalHref(href: string | undefined, base: string): string | null {
  if (!href || href.startsWith("#")) return null;
  try {
    const url = new URL(href.trim(), base);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password) return null;
    url.hash = "";
    return url.toString().slice(0, 2048);
  } catch {
    return null;
  }
}

const NON_CONTENT = "head, script, style, noscript, svg, template, iframe, canvas";
const LINE_BREAK = "p, div, li, h1, h2, h3, h4, h5, h6, section, article, header, footer, tr, blockquote, dt, dd";

/**
 * Readable page text with line breaks kept and link targets inlined as "text (url)",
 * so project, article and profile links survive. Email addresses are redacted.
 */
export function extractPageText(html: string, pageUrl: string, maxChars: number): string {
  const $ = load(html);
  $(NON_CONTENT).remove();

  $("a").each((_, element) => {
    const href = externalHref($(element).attr("href"), pageUrl);
    if (href) $(element).append(` (${href})`);
  });
  // Tags never glue neighbouring words together, and block elements start a new line.
  $("br").replaceWith("\n");
  $(LINE_BREAK).before("\n");
  $("*").before(" ").after(" ");

  const text = $.root().text().replace(EMAIL, " ");
  return text
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, maxChars);
}

export function parsePortfolioPage(html: string, pageUrl: string): ParsedPortfolioPage {
  const $ = load(html);
  const metas = attributesOf($, "meta");
  const titleTag = ($("head title").first().text() || $("title").first().text()).trim();
  const title =
    metaContent(metas, ["og:title", "twitter:title"])
    ?? (titleTag ? collapse(titleTag) : null);
  const description = metaContent(metas, ["og:description", "description", "twitter:description"]);
  const image = metaContent(metas, ["og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src"]);

  const icons = attributesOf($, "link").filter((l) =>
    (l.rel ?? "").toLowerCase().split(/\s+/).some((r) => r === "icon" || r === "apple-touch-icon"),
  );
  const iconHref =
    icons.find((l) => (l.rel ?? "").toLowerCase().includes("apple-touch-icon"))?.href
    ?? icons[0]?.href
    ?? "/favicon.ico";

  return {
    title: title ? title.slice(0, MAX_TITLE_CHARS) : null,
    description: description ? description.slice(0, MAX_DESCRIPTION_CHARS) : null,
    previewImageUrl: absoluteHttpsUrl(image, pageUrl),
    faviconUrl: absoluteHttpsUrl(iconHref, pageUrl),
  };
}

/** Bot walls that return 200 with a challenge page instead of the site. */
export function looksLikeBotChallenge(html: string): boolean {
  const head = html.slice(0, 20_000).toLowerCase();
  return (
    head.includes("cf-browser-verification")
    || head.includes("challenge-platform")
    || head.includes("<title>just a moment...</title>")
    || head.includes("<title>attention required! | cloudflare</title>")
    || head.includes("captcha-delivery.com")
  );
}