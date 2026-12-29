import { createHmac } from "node:crypto";
import { SafeFetchError, safeFetch, type SafeFetchDeps } from "@/lib/safe-fetch";

const TIMEOUT_MS = 8_000;
const PAUSES_MS = [1_000, 4_000];

type Attempt = { reason: string; again: boolean } | null;

async function attempt(
  address: string,
  body: string,
  headers: Record<string, string>,
  deps?: SafeFetchDeps,
): Promise<Attempt> {
  try {
    const { ok, status } = await safeFetch(
      address,
      {
        body,
        headers: { "content-type": "application/json", "user-agent": "Livefolio", ...headers },
        timeoutMs: TIMEOUT_MS,
      },
      deps,
    );
    if (ok) return null;
    if ([401, 403, 404, 410].includes(status)) {
      return { reason: `refused it (error ${status}). Check its address in Settings.`, again: false };
    }
    return { reason: `answered with error ${status}`, again: status === 429 || status >= 500 };
  } catch (error) {
    if (!(error instanceof SafeFetchError)) return { reason: "couldn't be reached", again: true };
    if (error.code === "TIMEOUT") return { reason: "took too long to answer", again: true };
    if (error.code === "REDIRECT") return { reason: "redirects to another address", again: false };
    if (error.code === "TOO_LARGE") return { reason: "sent back too much data", again: false };
    return { reason: "has an address we can't send to", again: false };
  }
}

/**
 * Sends JSON to an address outside Livefolio. Short outages are tried again.
 * Returns what went wrong, or null once it was accepted.
 */
export async function deliver(
  address: string,
  payload: unknown,
  options: { headers?: Record<string, string>; retry?: boolean; pauses?: number[] } = {},
  deps?: SafeFetchDeps,
): Promise<string | null> {
  const body = JSON.stringify(payload);
  const pauses = options.retry === false ? [] : (options.pauses ?? PAUSES_MS);
  for (let tries = 0; ; tries += 1) {
    const problem = await attempt(address, body, options.headers ?? {}, deps);
    if (!problem) return null;
    if (!problem.again || tries >= pauses.length) return problem.reason;
    await new Promise((resolve) => setTimeout(resolve, pauses[tries]));
  }
}

/**
 * Lets the receiver check that a webhook came from us and isn't an old one sent
 * again: `t` is the time, `v1` the HMAC-SHA256 of "<t>.<body>".
 */
export function signature(secret: string, payload: unknown, now = Date.now()): string {
  const t = Math.floor(now / 1000);
  const v1 = createHmac("sha256", secret).update(`${t}.${JSON.stringify(payload)}`).digest("hex");
  return `t=${t},v1=${v1}`;
}
