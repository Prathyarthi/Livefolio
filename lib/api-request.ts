export class ApiRequestError extends Error {
  /** HTTP status, when the server answered. */
  status?: number;
  upgradeRequired?: boolean;
  upgradeOrgSlug?: string | null;

  constructor(
    message: string,
    extras?: {
      status?: number;
      upgradeRequired?: boolean;
      upgradeOrgSlug?: string | null;
    },
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.status = extras?.status;
    this.upgradeRequired = extras?.upgradeRequired;
    this.upgradeOrgSlug = extras?.upgradeOrgSlug;
  }
}

export async function throwApiError(
  response: Response,
  fallbackMessage: string,
): Promise<never> {
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as {
    error?: unknown;
    message?: unknown;
    upgradeRequired?: unknown;
    upgradeOrgSlug?: unknown;
  } | null;
  const text = body ? "" : await response.text().catch(() => "");
  const message = [body?.error, body?.message].find(
    (value): value is string =>
      typeof value === "string" && value.trim().length > 0,
  );
  throw new ApiRequestError(message?.trim() || text.trim() || fallbackMessage, {
    status: response.status,
    upgradeRequired: body?.upgradeRequired === true,
    upgradeOrgSlug:
      typeof body?.upgradeOrgSlug === "string" ? body.upgradeOrgSlug : null,
  });
}

/** True for answers a retry can't change, such as "not found" or "not allowed". */
export function isFinalApiError(error: unknown): boolean {
  return (
    error instanceof ApiRequestError &&
    error.status !== undefined &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 408 &&
    error.status !== 429
  );
}

/** JSON request that throws the server's message on failure. */
export async function apiRequest<T>(
  url: string,
  options: {
    fallback: string;
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
    signal?: AbortSignal;
  },
): Promise<T> {
  const response = await fetch(url, {
    method: options.method ?? "GET",
    cache: "no-store",
    signal: options.signal,
    ...(options.body === undefined
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(options.body),
        }),
  });
  if (!response.ok) await throwApiError(response, options.fallback);
  return response.json() as Promise<T>;
}
