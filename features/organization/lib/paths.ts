export function orgPath(orgSlug: string, ...rest: string[]) {
  const extra = rest.length > 0 ? `/${rest.join("/")}` : "";
  return `/company/${orgSlug}${extra}`;
}

/** Public company profile page. */
export function orgPublicPath(orgSlug: string) {
  return orgPath(orgSlug);
}

/** Organization hiring dashboard. */
export function orgDashboardPath(orgSlug: string) {
  return orgPath(orgSlug, "dashboard");
}

/** Legacy alias — redirects to the org dashboard. */
export function orgWorkspacesPath(orgSlug: string) {
  return orgPath(orgSlug, "workspaces");
}

export function workspacePath(
  orgSlug: string,
  workspaceSlug: string,
  ...rest: string[]
) {
  return orgPath(orgSlug, workspaceSlug, ...rest);
}

/** Reserved org-level segments that are not workspace slugs. */
export const ORG_ROUTE_SEGMENTS = new Set([
  "dashboard",
  "workspaces",
  "settings",
  "billing",
]);