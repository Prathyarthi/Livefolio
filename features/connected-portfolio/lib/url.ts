export const CONNECTED_PORTFOLIO_PLATFORMS = [
  "framer",
  "webflow",
  "behance",
  "dribbble",
  "notion",
  "custom",
] as const;

export type ConnectedPortfolioPlatform = (typeof CONNECTED_PORTFOLIO_PLATFORMS)[number];

export const PLATFORM_LABELS: Record<ConnectedPortfolioPlatform, string> = {
  framer: "Framer",
  webflow: "Webflow",
  behance: "Behance",
  dribbble: "Dribbble",
  notion: "Notion",
  custom: "Website",
};

export const MAX_CONNECTED_URL_LENGTH = 2048;

const PLATFORM_HOSTS: Array<[ConnectedPortfolioPlatform, string[]]> = [
  ["framer", ["framer.website", "framer.ai", "framer.app", "framer.photos", "framer.media"]],
  ["webflow", ["webflow.io"]],
  ["behance", ["behance.net"]],
  ["dribbble", ["dribbble.com"]],
  ["notion", ["notion.site", "notion.so"]],
];

function hostMatches(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

export function detectPlatform(hostname: string): ConnectedPortfolioPlatform {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  for (const [platform, domains] of PLATFORM_HOSTS) {
    if (domains.some((domain) => hostMatches(host, domain))) return platform;
  }
  return "custom";
}

export function platformLabel(platform: string | null | undefined): string {
  return PLATFORM_LABELS[(platform ?? "custom") as ConnectedPortfolioPlatform] ?? PLATFORM_LABELS.custom;
}

export type ConnectedUrlResult =
  | { ok: true; url: string; hostname: string; platform: ConnectedPortfolioPlatform }
  | { ok: false; error: string };

const IPV4_LITERAL = /^\d{1,3}(\.\d{1,3}){3}$/;

/**
 * Validate a pasted portfolio URL. Accepts bare domains, upgrades http to https,
 * and rejects anything that is not a public https page on a named host.
 * `blockedHosts` are root domains that cannot be connected (Livefolio's own).
 */
export function validateConnectedPortfolioUrl(
  raw: unknown,
  blockedHosts: string[] = [],
): ConnectedUrlResult {
  if (typeof raw !== "string" || !raw.trim()) {
    return { ok: false, error: "Paste the link to your portfolio." };
  }
  const trimmed = raw.trim();
  if (trimmed.length > MAX_CONNECTED_URL_LENGTH) {
    return { ok: false, error: "That link is too long." };
  }
  if (/\s/.test(trimmed)) {
    return { ok: false, error: "Links cannot contain spaces." };
  }

  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed);
  if (hasScheme && !/^https?:\/\//i.test(trimmed)) {
    return { ok: false, error: "Use a link that starts with https://." };
  }
  const withScheme = hasScheme
    ? trimmed
    : `https://${trimmed.replace(/^\/\//, "")}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { ok: false, error: "That does not look like a valid link." };
  }

  if (parsed.protocol === "http:") parsed.protocol = "https:";
  if (parsed.protocol !== "https:") {
    return { ok: false, error: "Use a link that starts with https://." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "Links cannot include a username or password." };
  }
  if (parsed.port && parsed.port !== "443") {
    return { ok: false, error: "Use a standard https link without a custom port." };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (
    !hostname.includes(".")
    || hostname.startsWith("[")
    || IPV4_LITERAL.test(hostname)
    || hostname === "localhost"
    || hostname.endsWith(".localhost")
    || hostname.endsWith(".local")
    || hostname.endsWith(".internal")
  ) {
    return { ok: false, error: "Use a public link with a domain name." };
  }

  for (const blocked of blockedHosts) {
    const root = blocked.toLowerCase();
    if (root && hostMatches(hostname, root)) {
      return {
        ok: false,
        error: "That is a Livefolio link. Connect the portfolio site you built elsewhere.",
      };
    }
  }

  parsed.hash = "";
  parsed.hostname = hostname;
  return {
    ok: true,
    url: parsed.toString(),
    hostname,
    platform: detectPlatform(hostname),
  };
}

/** Re-check a stored URL before redirecting to it. */
export function safeRedirectTarget(stored: string | null | undefined): string | null {
  if (!stored) return null;
  const result = validateConnectedPortfolioUrl(stored);
  return result.ok ? result.url : null;
}
