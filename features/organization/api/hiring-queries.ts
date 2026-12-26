import type { QueryClient } from "@tanstack/react-query";

/**
 * Every query about a company's jobs, tasks and activity starts with this key.
 * One change shows up in several of them (board, overview, activity), so they
 * are refreshed together.
 */
export function hiringKey(orgSlug: string, ...rest: unknown[]) {
  return ["hiring", orgSlug, ...rest];
}

export function invalidateHiring(queryClient: QueryClient, orgSlug: string) {
  return queryClient.invalidateQueries({ queryKey: hiringKey(orgSlug) });
}
