import Elysia from "elysia";
import { prisma } from "@/lib/prisma";
import { decodeCursor, encodeCursor } from "@/lib/notifications-core";
import { toErrorResponse } from "@/lib/service-error";
import { loadCompanyScope } from "@/features/organization/server/scope";

const PAGE_SIZE = 30;

export const activity = new Elysia({ prefix: "/activity" })
  .onError(({ error, set }) => {
    const refusal = toErrorResponse(error);
    if (!refusal) return;
    set.status = refusal.status;
    return refusal.body;
  })

  // Newest first. ?job and ?workspace narrow it, ?cursor continues it.
  .get("/org/:orgSlug", async ({ request, params, query }) => {
    const scope = await loadCompanyScope(
      request,
      params.orgSlug,
      query.workspace || null,
    );
    const cursor = decodeCursor(query.cursor);
    const rows = await prisma.activityEvent.findMany({
      where: {
        organizationId: scope.organizationId,
        workspaceId: { in: scope.workspaceIds },
        ...(query.job ? { jobId: query.job } : {}),
        ...(cursor
          ? {
              OR: [
                { createdAt: { lt: cursor.createdAt } },
                { createdAt: cursor.createdAt, id: { lt: cursor.id } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        type: true,
        entityType: true,
        entityId: true,
        payload: true,
        workflowName: true,
        createdAt: true,
        actor: { select: { id: true, name: true, avatar: true } },
        job: { select: { id: true, title: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: PAGE_SIZE + 1,
    });
    const page = rows.slice(0, PAGE_SIZE);

    const applicationIds = page
      .filter((row) => row.entityType === "application")
      .map((row) => row.entityId);
    const applications = applicationIds.length
      ? await prisma.application.findMany({
          where: {
            id: { in: [...new Set(applicationIds)] },
            job: { organizationId: scope.organizationId },
          },
          select: { id: true, user: { select: { name: true } } },
        })
      : [];
    const applicants = new Map(applications.map((row) => [row.id, row.user.name]));

    return {
      items: page.map((row) => ({
        ...row,
        // The applicant is the actor here, and their name must go with the application.
        actor: row.type === "application.submitted" ? null : row.actor,
        // Null once the application is gone.
        applicantName:
          row.entityType === "application" ? (applicants.get(row.entityId) ?? null) : null,
      })),
      nextCursor: rows.length > PAGE_SIZE ? encodeCursor(page[page.length - 1]) : null,
    };
  });
