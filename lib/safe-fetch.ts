import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { Agent, fetch as undiciFetch } from "undici";

export const SAFE_FETCH_MAX_REDIRECTS = 3;
export const SAFE_FETCH_DEFAULT_TIMEOUT_MS = 20_000;
export const SAFE_FETCH_DEFAULT_MAX_BYTES = 1_500_000;

export class SafeFetchError extends Error {
  constructor(
    message: string,
    readonly code:
      | "INVALID_URL"
      | "BLOCKED_ADDRESS"
      | "REDIRECT"
      | "TIMEOUT"
      | "TOO_LARGE"
      | "HTTP",
  ) {
    super(message);
    this.name = "SafeFetchError";
  }
}

export type ResolvedAddress = {
  address: string;
  family: 4 | 6;
};

export type SafeFetchDeps = {
  lookup?: (hostname: string) => Promise<ResolvedAddress[]>;
  fetch?: (
    input: string | URL,
    init?: {
      method?: string;
      redirect?: "manual" | "follow" | "error";
      headers?: Record<string, string>;
      body?: string;
      signal?: AbortSignal;
      dispatcher?: unknown;
    },
  ) => Promise<{
    status: number;
    ok: boolean;
    headers: { get(name: string): string | null };
    body: {
      getReader(): {
        read(): Promise<{ done: boolean; value?: Uint8Array }>;
        releaseLock(): void;
      };
      cancel(): Promise<void>;
    } | null;
  }>;
  now?: () => number;
};

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata.google.com",
  "metadata",
]);

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = (value << 8) + octet;
  }
  return value >>> 0;
}

function ipv4InCidr(ip: string, cidr: string): boolean {
  const [base, bitsRaw] = cidr.split("/");
  const bits = Number(bitsRaw);
  const ipInt = ipv4ToInt(ip);
  const baseInt = ipv4ToInt(base ?? "");
  if (ipInt == null || baseInt == null || !Number.isInteger(bits)) return false;
  if (bits === 0) return true;
  const mask = bits === 32 ? 0xffffffff : (~((1 << (32 - bits)) - 1)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

const BLOCKED_IPV4_CIDRS = [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.0.2.0/24",
  "192.88.99.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "198.51.100.0/24",
  "203.0.113.0/24",
  "224.0.0.0/4",
  "240.0.0.0/4",
];

function expandIpv6(ip: string): number[] | null {
  const trimmed = ip.trim().toLowerCase();
  if (!trimmed.includes(":")) return null;
  const [head, tail] = trimmed.split("::");
  const headParts = head ? head.split(":") : [];
  const tailParts = tail ? tail.split(":") : [];
  if (trimmed.includes("::")) {
    if (headParts.length + tailParts.length > 8) return null;
  } else if (headParts.length !== 8) {
    return null;
  }
  const missing = 8 - (headParts.length + tailParts.length);
  const parts = [
    ...headParts,
    ...Array.from({ length: Math.max(0, missing) }, () => "0"),
    ...tailParts,
  ];
  if (parts.length !== 8) return null;
  const groups: number[] = [];
  for (const part of parts) {
    if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
    groups.push(Number.parseInt(part, 16));
  }
  return groups;
}

function ipv4FromMappedIpv6(groups: number[]): string | null {
  const prefixZero = groups.slice(0, 5).every((group) => group === 0);
  if (!prefixZero) return null;
  if (groups[5] !== 0xffff && groups[5] !== 0) return null;
  const high = groups[6] ?? 0;
  const low = groups[7] ?? 0;
  return `${(high >> 8) & 0xff}.${high & 0xff}.${(low >> 8) & 0xff}.${low & 0xff}`;
}

function ipv6HasPrefix(groups: number[], prefix: number[], bits: number): boolean {
  let remaining = bits;
  for (let i = 0; i < 8 && remaining > 0; i++) {
    const take = Math.min(16, remaining);
    const mask = take === 16 ? 0xffff : (0xffff << (16 - take)) & 0xffff;
    if (((groups[i] ?? 0) & mask) !== ((prefix[i] ?? 0) & mask)) return false;
    remaining -= take;
  }
  return true;
}

export function isBlockedIpAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) {
    return BLOCKED_IPV4_CIDRS.some((cidr) => ipv4InCidr(address, cidr));
  }
  if (family !== 6) return true;

  const groups = expandIpv6(address);
  if (!groups) return true;

  const mapped = ipv4FromMappedIpv6(groups);
  if (mapped && (groups[5] === 0xffff || groups.slice(0, 6).every((g) => g === 0))) {
    return isBlockedIpAddress(mapped);
  }

  // Unspecified, loopback, unique-local, link-local, multicast, documentation, discard.
  if (groups.every((group) => group === 0)) return true;
  if (groups.slice(0, 7).every((group) => group === 0) && groups[7] === 1) return true;
  if (ipv6HasPrefix(groups, [0xfc00], 7)) return true;
  if (ipv6HasPrefix(groups, [0xfe80], 10)) return true;
  if (ipv6HasPrefix(groups, [0xff00], 8)) return true;
  if (ipv6HasPrefix(groups, [0x2001, 0x0db8], 32)) return true;
  if (ipv6HasPrefix(groups, [0x0100], 64)) return true;
  if (ipv6HasPrefix(groups, [0x2001, 0x0000], 32)) return true;
  if (ipv6HasPrefix(groups, [0x2001, 0x0002], 48)) return true;
  return false;
}

export function parseHttpsUrl(raw: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new SafeFetchError("URL is invalid", "INVALID_URL");
  }
  if (parsed.protocol !== "https:") {
    throw new SafeFetchError("Only HTTPS URLs are allowed", "INVALID_URL");
  }
  if (parsed.username || parsed.password) {
    throw new SafeFetchError("URLs must not contain credentials", "INVALID_URL");
  }
  const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!hostname) {
    throw new SafeFetchError("URL host is required", "INVALID_URL");
  }
  if (BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith(".localhost")) {
    throw new SafeFetchError("URL host is not allowed", "BLOCKED_ADDRESS");
  }
  return parsed;
}

async function defaultLookup(hostname: string): Promise<ResolvedAddress[]> {
  const records = await lookup(hostname, { all: true, verbatim: true });
  return records.map((record) => ({
    address: record.address,
    family: record.family === 6 ? 6 : 4,
  }));
}

export async function resolvePublicAddresses(
  hostname: string,
  deps: SafeFetchDeps = {},
): Promise<ResolvedAddress[]> {
  const host = hostname.replace(/^\[|\]$/g, "");
  const literalFamily = isIP(host);
  const addresses: ResolvedAddress[] = literalFamily
    ? [{ address: host, family: literalFamily === 6 ? 6 : 4 }]
    : await (deps.lookup ?? defaultLookup)(host);

  if (addresses.length === 0) {
    throw new SafeFetchError("URL host could not be resolved", "BLOCKED_ADDRESS");
  }
  for (const record of addresses) {
    if (isBlockedIpAddress(record.address)) {
      throw new SafeFetchError("URL resolves to a blocked address", "BLOCKED_ADDRESS");
    }
  }
  return addresses;
}

function copyHeaders(headers: { get(name: string): string | null }): Headers {
  const out = new Headers();
  const iterable = headers as Headers;
  if (typeof iterable.forEach === "function") {
    iterable.forEach((value, key) => {
      out.set(key, value);
    });
  }
  return out;
}

function pinnedDispatcher(address: ResolvedAddress) {
  return new Agent({
    connect: {
      // Node's autoSelectFamily asks for `all: true` and expects an array.
      lookup: (_hostname, options, callback) => {
        if ((options as { all?: boolean } | undefined)?.all) {
          (callback as unknown as (
            err: null,
            addresses: { address: string; family: number }[],
          ) => void)(null, [{ address: address.address, family: address.family }]);
          return;
        }
        callback(null, address.address, address.family);
      },
    },
  });
}

async function readCappedBody(
  response: {
    body: {
      getReader(): {
        read(): Promise<{ done: boolean; value?: Uint8Array }>;
        releaseLock(): void;
      };
    } | null;
  },
  maxBytes: number,
  abort: AbortController,
): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        abort.abort();
        throw new SafeFetchError("Response exceeded the size limit", "TOO_LARGE");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(
    concatChunks(chunks, total),
  );
}

function concatChunks(chunks: Uint8Array[], total: number): Uint8Array {
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export type SafeFetchResult = {
  url: string;
  status: number;
  ok: boolean;
  headers: Headers;
  body: string;
};

export async function safeFetch(
  rawUrl: string,
  options: {
    /** Sends a POST with this body. Never follows a redirect with it. */
    body?: string;
    headers?: Record<string, string>;
    timeoutMs?: number;
    maxBytes?: number;
    maxRedirects?: number;
  } = {},
  deps: SafeFetchDeps = {},
): Promise<SafeFetchResult> {
  const timeoutMs = options.timeoutMs ?? SAFE_FETCH_DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? SAFE_FETCH_DEFAULT_MAX_BYTES;
  const maxRedirects = options.body !== undefined ? 0 : (options.maxRedirects ?? SAFE_FETCH_MAX_REDIRECTS);
  const fetchImpl = deps.fetch ?? undiciFetch;

  let current = parseHttpsUrl(rawUrl);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const addresses = await resolvePublicAddresses(current.hostname, deps);
    const pinned = addresses[0]!;
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), timeoutMs);
    const dispatcher = pinnedDispatcher(pinned);
    try {
      const response = await fetchImpl(current, {
        method: options.body === undefined ? "GET" : "POST",
        redirect: "manual",
        headers: options.headers,
        body: options.body,
        signal: abort.signal,
        dispatcher,
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        await response.body?.cancel().catch(() => undefined);
        if (!location) {
          throw new SafeFetchError("Redirect is missing a Location header", "REDIRECT");
        }
        if (hop === maxRedirects) {
          throw new SafeFetchError("Too many redirects", "REDIRECT");
        }
        current = parseHttpsUrl(new URL(location, current).toString());
        continue;
      }

      const body = await readCappedBody(response, maxBytes, abort);
      return {
        url: current.toString(),
        status: response.status,
        ok: response.ok,
        headers: copyHeaders(response.headers),
        body,
      };
    } catch (error) {
      if (error instanceof SafeFetchError) throw error;
      if (
        abort.signal.aborted
        || (error instanceof Error && error.name === "AbortError")
      ) {
        throw new SafeFetchError("Request timed out", "TIMEOUT");
      }
      throw error;
    } finally {
      clearTimeout(timer);
      const closable = dispatcher as { close?: () => Promise<void> | void; destroy?: () => void };
      if (typeof closable.close === "function") {
        await Promise.resolve(closable.close()).catch(() => undefined);
      } else if (typeof closable.destroy === "function") {
        closable.destroy();
      }
    }
  }

  throw new SafeFetchError("Too many redirects", "REDIRECT");
}

export async function safeFetchText(
  rawUrl: string,
  options?: Parameters<typeof safeFetch>[1],
  deps?: SafeFetchDeps,
): Promise<string> {
  const result = await safeFetch(rawUrl, options, deps);
  if (!result.ok) {
    throw new SafeFetchError(`Request failed (${result.status})`, "HTTP");
  }
  return result.body;
}
