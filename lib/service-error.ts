import { isOrgPlanLimitError } from "@/lib/org-entitlements";

/** A refusal the caller should see, with the status and body to answer with. */
export class ServiceError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409,
    message: string,
    private readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "ServiceError";
  }

  toBody() {
    return { error: this.message, ...this.extra };
  }
}

/** Status and body for expected refusals; null for anything else. */
export function toErrorResponse(error: unknown) {
  if (error instanceof ServiceError || isOrgPlanLimitError(error)) {
    return { status: error.status, body: error.toBody() };
  }
  return null;
}
