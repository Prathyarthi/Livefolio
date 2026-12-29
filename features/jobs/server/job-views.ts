import { prisma } from "@/lib/prisma";
import { ServiceError } from "@/lib/service-error";
import { jobViewQuery } from "@/features/jobs/lib/job-filters";

/**
 * Saved views belong to one person. They only hold filters, so opening one
 * still shows nothing beyond what that person can see at the time.
 */

const MAX_VIEWS = 30;

type Owner = { organizationId: string; userId: string };

export function listJobViews({ organizationId, userId }: Owner) {
  return prisma.jobView.findMany({
    where: { organizationId, userId },
    select: { id: true, name: true, query: true },
    orderBy: { name: "asc" },
  });
}

/** Saving under a name that is already taken updates that view. */
export async function saveJobView(
  { organizationId, userId }: Owner,
  input: { name: string; query: string },
) {
  const name = input.name.trim();
  if (!name) throw new ServiceError(400, "Name this view");
  const views = await listJobViews({ organizationId, userId });
  const same = views.find((view) => view.name.toLowerCase() === name.toLowerCase());
  if (!same && views.length >= MAX_VIEWS) {
    throw new ServiceError(400, `You can save up to ${MAX_VIEWS} views. Delete one first.`);
  }
  const query = jobViewQuery(Object.fromEntries(new URLSearchParams(input.query)));
  const saved = same?.name ?? name;
  await prisma.jobView.upsert({
    where: { organizationId_userId_name: { organizationId, userId, name: saved } },
    create: { organizationId, userId, name: saved, query },
    update: { query },
  });
}

export async function deleteJobView({ organizationId, userId }: Owner, id: string) {
  await prisma.jobView.deleteMany({ where: { id, organizationId, userId } });
}
