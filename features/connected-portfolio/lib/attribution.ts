export type ViewerMembership = {
  organizationId: string;
  organizationName: string;
  createdAt: Date;
};

export type ViewerAttribution = {
  viewerUserId: string;
  organizationId: string;
  organizationName: string;
};

/**
 * Company attribution for one view or visit. Only signed-in members of a company count,
 * and owners viewing their own profile are never attributed. When someone belongs to
 * several companies the oldest membership wins so the label is stable.
 */
export function attributeViewer(input: {
  viewerUserId: string | null | undefined;
  ownerUserId: string;
  memberships: ViewerMembership[];
}): ViewerAttribution | null {
  const { viewerUserId, ownerUserId, memberships } = input;
  if (!viewerUserId || viewerUserId === ownerUserId) return null;
  const named = memberships.filter((m) => m.organizationName.trim());
  if (named.length === 0) return null;
  const first = [...named].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
  )[0]!;
  return {
    viewerUserId,
    organizationId: first.organizationId,
    organizationName: first.organizationName.trim().slice(0, 120),
  };
}

export type ViewerEvent = {
  at: Date;
  organizationId: string | null;
  organizationName: string | null;
};

export type ViewerCompany = {
  organizationId: string;
  name: string;
  views: number;
  visits: number;
  lastSeenAt: string;
};

/** Companies behind attributed profile views and portfolio visits, most recent first. */
export function summarizeViewerCompanies(input: {
  views: ViewerEvent[];
  visits: ViewerEvent[];
}): ViewerCompany[] {
  const companies = new Map<string, ViewerCompany>();

  const add = (event: ViewerEvent, kind: "views" | "visits") => {
    if (!event.organizationId || !event.organizationName) return;
    const existing = companies.get(event.organizationId) ?? {
      organizationId: event.organizationId,
      name: event.organizationName,
      views: 0,
      visits: 0,
      lastSeenAt: event.at.toISOString(),
    };
    existing[kind] += 1;
    if (event.at.toISOString() > existing.lastSeenAt) {
      existing.lastSeenAt = event.at.toISOString();
      existing.name = event.organizationName;
    }
    companies.set(event.organizationId, existing);
  };

  input.views.forEach((e) => add(e, "views"));
  input.visits.forEach((e) => add(e, "visits"));

  return [...companies.values()].sort((a, b) =>
    b.lastSeenAt.localeCompare(a.lastSeenAt),
  );
}