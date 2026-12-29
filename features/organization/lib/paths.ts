export function orgPath(orgSlug: string, ...rest: string[]) {
  const extra = rest.length > 0 ? `/${rest.join("/")}` : "";
  return `/company/${orgSlug}${extra}`;
}

/** Public company profile page. */
export function orgPublicPath(orgSlug: string) {
  return orgPath(orgSlug);
}

function withWorkspace(path: string, workspaceId?: string | null) {
  return workspaceId
    ? `${path}?workspace=${encodeURIComponent(workspaceId)}`
    : path;
}

/** Hiring dashboard for the company, or for one workspace. */
export function orgDashboardPath(orgSlug: string, workspaceId?: string | null) {
  return withWorkspace(orgPath(orgSlug, "dashboard"), workspaceId);
}

export function orgJobsPath(orgSlug: string, workspaceId?: string | null) {
  return withWorkspace(orgPath(orgSlug, "jobs"), workspaceId);
}

export function newJobPath(orgSlug: string, workspaceId?: string | null) {
  return withWorkspace(orgPath(orgSlug, "jobs", "new"), workspaceId);
}

export function jobPath(orgSlug: string, jobId: string, ...rest: string[]) {
  return orgPath(orgSlug, "jobs", jobId, ...rest);
}

/** The list of workflows, or one of them. */
export function workflowPath(orgSlug: string, id?: string) {
  return orgPath(orgSlug, "workflows", ...(id ? [id] : []));
}

/** The list of agents, or one of them. */
export function agentsPath(orgSlug: string, id?: string, ...rest: string[]) {
  return orgPath(orgSlug, "agents", ...(id ? [id, ...rest] : []));
}

export function reportsPath(orgSlug: string, workspaceId?: string | null) {
  return withWorkspace(orgPath(orgSlug, "reports"), workspaceId);
}

/** The hiring agent: from a brief to a shortlist. */
export function agentPath(orgSlug: string, workspaceId?: string | null) {
  return withWorkspace(orgPath(orgSlug, "agent"), workspaceId);
}

export function settingsPath(
  orgSlug: string,
  section?: "branding" | "stages" | "integrations" | "workspaces" | "team",
) {
  return orgPath(orgSlug, "settings", ...(section ? [section] : []));
}

export function workspaceSettingsPath(orgSlug: string, workspaceId: string) {
  return orgPath(orgSlug, "settings", "workspaces", workspaceId);
}

/**
 * Where an old workspace link goes now. `segments` is everything after the
 * company, starting with the workspace slug it used to carry.
 */
export function legacyWorkspacePath(orgSlug: string, segments: string[]) {
  const [section, ...rest] = segments.slice(1);
  const encoded = rest.map(encodeURIComponent);
  if (section === "jobs") return orgPath(orgSlug, "jobs", ...encoded);
  if (section === "talent" || section === "agent" || section === "settings") {
    return orgPath(orgSlug, section);
  }
  return orgDashboardPath(orgSlug);
}
