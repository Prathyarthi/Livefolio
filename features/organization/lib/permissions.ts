export const ORG_ROLES = [
  "owner",
  "admin",
  "recruitment_lead",
  "recruiter",
  "hiring_manager",
] as const;

export type OrgRole = (typeof ORG_ROLES)[number];

/** Roles that can be assigned when adding or updating members (not owner). */
export const ASSIGNABLE_ORG_ROLES = [
  "admin",
  "recruitment_lead",
  "recruiter",
  "hiring_manager",
] as const;

export type AssignableOrgRole = (typeof ASSIGNABLE_ORG_ROLES)[number];

export const ORG_ROLE_LABELS: Record<OrgRole, string> = {
  owner: "Owner",
  admin: "Admin",
  recruitment_lead: "Recruitment lead",
  recruiter: "Recruiter",
  hiring_manager: "Hiring manager",
};

export function orgRoleLabel(role: string): string {
  return isOrgRole(role) ? ORG_ROLE_LABELS[role] : role;
}

export function isOrgRole(value: string): value is OrgRole {
  return (ORG_ROLES as readonly string[]).includes(value);
}

export function isAssignableOrgRole(value: string): value is AssignableOrgRole {
  return (ASSIGNABLE_ORG_ROLES as readonly string[]).includes(value);
}

/** Can manage company settings and members. */
export function canManageOrganization(role: string): boolean {
  return role === "owner" || role === "admin";
}

/** Can create, edit, publish, and close jobs. */
export function canManageJobs(role: string): boolean {
  return (
    role === "owner" ||
    role === "admin" ||
    role === "recruitment_lead" ||
    role === "recruiter"
  );
}

/** Can set up workflows. A recruitment lead can only do so inside their own workspaces. */
export function canManageWorkflows(role: string): boolean {
  return canManageOrganization(role) || role === "recruitment_lead";
}

/** Can see how hiring runs, including who has overdue tasks. */
export function canViewReports(role: string): boolean {
  return canManageOrganization(role) || role === "recruitment_lead";
}

/** Can view applicants for jobs in the org. */
export function canViewApplicants(role: string): boolean {
  return (
    canManageJobs(role) ||
    role === "hiring_manager"
  );
}

/** Move stages, shortlist, and add notes. */
export function canManageApplicants(role: string): boolean {
  return canViewApplicants(role);
}
