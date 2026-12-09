"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

export class ApiRequestError extends Error {
  upgradeRequired?: boolean;
  upgradeOrgSlug?: string | null;

  constructor(
    message: string,
    extras?: { upgradeRequired?: boolean; upgradeOrgSlug?: string | null },
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.upgradeRequired = extras?.upgradeRequired;
    this.upgradeOrgSlug = extras?.upgradeOrgSlug;
  }
}

async function throwApiError(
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
  throw new ApiRequestError(
    message?.trim() || text.trim() || fallbackMessage,
    {
      upgradeRequired: body?.upgradeRequired === true,
      upgradeOrgSlug:
        typeof body?.upgradeOrgSlug === "string" ? body.upgradeOrgSlug : null,
    },
  );
}

export type OrganizationWorkspace = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  publishedJobs: number;
  totalJobs: number;
  applicants: number;
  customJobFields?: unknown;
};

export type OrganizationSummary = {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  bannerUrl: string | null;
  brandColor: string | null;
  description: string | null;
  verified?: boolean;
  _count?: { jobs: number; members: number; workspaces?: number };
  workspaces?: OrganizationWorkspace[];
};

export type OrganizationMembership = {
  role: string;
  organization: OrganizationSummary;
};

export type OrganizationSocialLink = {
  platform: string;
  url: string;
};

export type OrganizationDetail = Omit<OrganizationSummary, "workspaces"> & {
  websiteUrl: string | null;
  location: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  industry: string | null;
  productsServices: string | null;
  additionalInfo: string | null;
  socialLinks: OrganizationSocialLink[] | unknown;
  role: string;
  permissions: {
    manageOrganization: boolean;
    manageJobs: boolean;
  };
  /** Hiring plan tier; Free has no Talent search. */
  planTier?: "free" | "pro" | "business";
  jobCounts: {
    draft: number;
    published: number;
    paused: number;
    closed: number;
    total: number;
  };
  workspaces: OrganizationWorkspace[];
};

export type WorkspaceDetail = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  customJobFields?: any;
  organization: { id: string; slug: string; name: string };
  role: string;
  permissions: {
    manageOrganization: boolean;
    manageJobs: boolean;
  };
  jobCounts: {
    draft: number;
    published: number;
    paused: number;
    closed: number;
    total: number;
  };
};

export type WorkspaceDashboardAttention = {
  id: string;
  kind: "new_applicant" | "quiet_job";
  title: string;
  subtitle: string;
  href: string;
  submittedAt?: string;
};

export type WorkspaceDashboard = {
  greetingName: string | null;
  workspace: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
  };
  metrics: {
    totalApplicants: number;
    needsReview: number;
    inPipeline: number;
    offersHired: number;
    applicantsDeltaPct: number | null;
    needsReviewDeltaPct: number | null;
  };
  trend: Array<{ date: string; count: number }>;
  pipeline: {
    new: number;
    reviewing: number;
    shortlisted: number;
    interview: number;
    offer: number;
    hired: number;
    rejected: number;
  };
  attention: WorkspaceDashboardAttention[];
  jobs: Array<{
    id: string;
    title: string;
    status: string;
    applicantCount: number;
    updatedAt: string;
    publishedAt: string | null;
  }>;
};

export type OrganizationDashboardWorkspace = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  publishedJobs: number;
  totalJobs: number;
  applicants: number;
  needsReview: number;
};

export type OrganizationDashboard = {
  greetingName: string | null;
  organization: {
    id: string;
    name: string;
    slug: string;
  };
  metrics: {
    workspaces: number;
    openRoles: number;
    totalJobs: number;
    applicants: number;
    hired: number;
  };
  workspaces: OrganizationDashboardWorkspace[];
  permissions: {
    manageOrganization: boolean;
  };
};

export function useOrganizations(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ["organizations"],
    enabled: options?.enabled ?? true,
    queryFn: async () => {
      const res = await fetch("/api/organizations", { cache: "no-store" });
      if (!res.ok) await throwApiError(res, "Failed to load organizations");
      return res.json() as Promise<OrganizationMembership[]>;
    },
  });
}

export function useOrganization(slug: string | undefined) {
  return useQuery({
    queryKey: ["organizations", slug],
    enabled: Boolean(slug),
    queryFn: async () => {
      const res = await fetch(`/api/organizations/${slug}`, {
        cache: "no-store",
      });
      if (!res.ok) await throwApiError(res, "Failed to load organization");
      return res.json() as Promise<OrganizationDetail>;
    },
  });
}

export function useWorkspace(
  orgSlug: string | undefined,
  workspaceSlug: string | undefined,
) {
  return useQuery({
    queryKey: ["organizations", orgSlug, "workspaces", workspaceSlug],
    enabled: Boolean(orgSlug && workspaceSlug),
    queryFn: async () => {
      const res = await fetch(
        `/api/organizations/${orgSlug}/workspaces/${workspaceSlug}`,
        { cache: "no-store" },
      );
      if (!res.ok) await throwApiError(res, "Failed to load workspace");
      return res.json() as Promise<WorkspaceDetail>;
    },
  });
}

export function useWorkspaceDashboard(
  orgSlug: string | undefined,
  workspaceSlug: string | undefined,
) {
  return useQuery({
    queryKey: [
      "organizations",
      orgSlug,
      "workspaces",
      workspaceSlug,
      "dashboard",
    ],
    enabled: Boolean(orgSlug && workspaceSlug),
    queryFn: async () => {
      const res = await fetch(
        `/api/organizations/${orgSlug}/workspaces/${workspaceSlug}/dashboard`,
        { cache: "no-store" },
      );
      if (!res.ok) await throwApiError(res, "Failed to load workspace dashboard");
      return res.json() as Promise<WorkspaceDashboard>;
    },
  });
}

export function useOrganizationDashboard(orgSlug: string | undefined) {
  return useQuery({
    queryKey: ["organizations", orgSlug, "dashboard"],
    enabled: Boolean(orgSlug),
    queryFn: async () => {
      const res = await fetch(`/api/organizations/${orgSlug}/dashboard`, {
        cache: "no-store",
      });
      if (!res.ok) await throwApiError(res, "Failed to load organization dashboard");
      return res.json() as Promise<OrganizationDashboard>;
    },
  });
}

export function useCreateWorkspace(orgSlug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      name: string;
      slug?: string;
      description?: string;
    }) => {
      const res = await fetch(`/api/organizations/${orgSlug}/workspaces`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) await throwApiError(res, "Failed to create workspace");
      return res.json() as Promise<{
        id: string;
        name: string;
        slug: string;
        description: string | null;
      }>;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["organizations"] });
      qc.invalidateQueries({ queryKey: ["organizations", orgSlug] });
      qc.invalidateQueries({ queryKey: ["organizations", orgSlug, "dashboard"] });
    },
  });
}

export function useUpdateWorkspace(orgSlug: string, workspaceSlug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      const res = await fetch(
        `/api/organizations/${orgSlug}/workspaces/${workspaceSlug}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        },
      );
      if (!res.ok) await throwApiError(res, "Failed to update workspace");
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["organizations"] });
      qc.invalidateQueries({ queryKey: ["organizations", orgSlug] });
      qc.invalidateQueries({ queryKey: ["organizations", orgSlug, "workspaces", workspaceSlug] });
    },
  });
}

export function useCreateOrganization() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      name: string;
      slug?: string;
      description?: string;
      websiteUrl?: string;
      location?: string;
    }) => {
      const res = await fetch("/api/organizations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) await throwApiError(res, "Failed to create organization");
      return res.json() as Promise<OrganizationMembership>;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["organizations"] }),
  });
}

export type OrgSlugCheckResult = {
  available: boolean;
  slug?: string;
  reason?: "invalid" | "taken";
};

export async function checkOrganizationSlug(
  slug: string,
): Promise<OrgSlugCheckResult> {
  const res = await fetch("/api/organizations/slug/check", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ slug }),
  });
  if (!res.ok) await throwApiError(res, "Failed to check organization slug");
  return res.json() as Promise<OrgSlugCheckResult>;
}

export function useUpdateOrganization(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      const res = await fetch(`/api/organizations/${slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) await throwApiError(res, "Failed to update organization");
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["organizations"] });
      qc.invalidateQueries({ queryKey: ["organizations", slug] });
      qc.invalidateQueries({ queryKey: ["jobs"] });
    },
  });
}

export type OrgMember = {
  id: string;
  role: string;
  createdAt: string;
  user: {
    id: string;
    name: string | null;
    email: string;
    avatar: string | null;
  };
  workspaceIds: string[];
};

export function useOrgMembers(slug: string | undefined) {
  return useQuery({
    queryKey: ["organizations", slug, "members"],
    enabled: Boolean(slug),
    queryFn: async () => {
      const res = await fetch(`/api/organizations/${slug}/members`, {
        cache: "no-store",
      });
      if (!res.ok) await throwApiError(res, "Failed to load members");
      return res.json() as Promise<OrgMember[]>;
    },
  });
}

function invalidateOrgMembers(qc: ReturnType<typeof useQueryClient>, slug: string) {
  qc.invalidateQueries({ queryKey: ["organizations", slug, "members"] });
  qc.invalidateQueries({ queryKey: ["organizations", slug, "invites"] });
  qc.invalidateQueries({ queryKey: ["organizations"] });
  qc.invalidateQueries({ queryKey: ["organizations", slug] });
}

export type OrgInvite = {
  id: string;
  email: string;
  role: string;
  createdAt: string;
  expiresAt: string;
};

export function useOrgInvites(slug: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["organizations", slug, "invites"],
    enabled: Boolean(slug) && enabled,
    queryFn: async () => {
      const res = await fetch(`/api/organizations/${slug}/invites`, {
        cache: "no-store",
      });
      if (!res.ok) await throwApiError(res, "Failed to load invites");
      return res.json() as Promise<OrgInvite[]>;
    },
  });
}

function workspaceMembersKey(
  orgSlug: string,
  workspaceSlug: string,
) {
  return ["organizations", orgSlug, "workspaces", workspaceSlug, "members"] as const;
}

export function useWorkspaceMembers(
  orgSlug: string | undefined,
  workspaceSlug: string | undefined,
) {
  return useQuery({
    queryKey: workspaceMembersKey(orgSlug ?? "", workspaceSlug ?? ""),
    enabled: Boolean(orgSlug && workspaceSlug),
    queryFn: async () => {
      const res = await fetch(
        `/api/organizations/${orgSlug}/workspaces/${workspaceSlug}/members`,
        { cache: "no-store" },
      );
      if (!res.ok) await throwApiError(res, "Failed to load members");
      return res.json() as Promise<OrgMember[]>;
    },
  });
}

function invalidateWorkspaceMembers(
  qc: ReturnType<typeof useQueryClient>,
  orgSlug: string,
  workspaceSlug: string,
) {
  qc.invalidateQueries({
    queryKey: workspaceMembersKey(orgSlug, workspaceSlug),
  });
  invalidateOrgMembers(qc, orgSlug);
}

export function useAddWorkspaceMember(orgSlug: string, workspaceSlug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: { email: string; role: string }) => {
      const res = await fetch(
        `/api/organizations/${orgSlug}/workspaces/${workspaceSlug}/members`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        },
      );
      if (!res.ok) await throwApiError(res, "Failed to add member");
      return res.json() as Promise<
        | OrgMember
        | { invited: true; id: string; email: string; role: string }
      >;
    },
    onSuccess: () => invalidateWorkspaceMembers(qc, orgSlug, workspaceSlug),
  });
}

export function useRemoveWorkspaceMember(
  orgSlug: string,
  workspaceSlug: string,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (memberId: string) => {
      const res = await fetch(
        `/api/organizations/${orgSlug}/workspaces/${workspaceSlug}/members/${memberId}`,
        { method: "DELETE" },
      );
      if (!res.ok) await throwApiError(res, "Failed to remove member");
      return res.json() as Promise<{ ok: boolean }>;
    },
    onSuccess: () => invalidateWorkspaceMembers(qc, orgSlug, workspaceSlug),
  });
}

export function useAddOrgMember(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      email: string;
      role: string;
      workspaceIds?: string[];
    }) => {
      const res = await fetch(`/api/organizations/${slug}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) await throwApiError(res, "Failed to send invite");
      return res.json() as Promise<{
        invited: true;
        id: string;
        email: string;
        role: string;
      }>;
    },
    onSuccess: () => invalidateOrgMembers(qc, slug),
  });
}

export function useRevokeOrgInvite(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (inviteId: string) => {
      const res = await fetch(
        `/api/organizations/${slug}/invites/${inviteId}`,
        { method: "DELETE" },
      );
      if (!res.ok) await throwApiError(res, "Failed to revoke invite");
      return res.json() as Promise<{ ok: boolean }>;
    },
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["organizations", slug, "invites"] }),
  });
}

export function useUpdateOrgMemberRole(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      memberId: string;
      role?: string;
      workspaceIds?: string[];
    }) => {
      const res = await fetch(
        `/api/organizations/${slug}/members/${data.memberId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            role: data.role,
            workspaceIds: data.workspaceIds,
          }),
        },
      );
      if (!res.ok) await throwApiError(res, "Failed to update member role");
      return res.json() as Promise<OrgMember>;
    },
    onSuccess: () => invalidateOrgMembers(qc, slug),
  });
}

export function useRemoveOrgMember(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (memberId: string) => {
      const res = await fetch(
        `/api/organizations/${slug}/members/${memberId}`,
        { method: "DELETE" },
      );
      if (!res.ok) await throwApiError(res, "Failed to remove member");
      return res.json() as Promise<{ ok: boolean }>;
    },
    onSuccess: () => invalidateOrgMembers(qc, slug),
  });
}