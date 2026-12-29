import { redirect } from "next/navigation";
import { legacyWorkspacePath } from "@/features/organization/lib/paths";

/** Old links carried a workspace slug: /company/acme/engineering/jobs/123. */
export default async function LegacyWorkspaceRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; legacyPath: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ orgSlug, legacyPath }, query] = await Promise.all([
    params,
    searchParams,
  ]);
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    for (const item of [value ?? []].flat()) search.append(key, item);
  }
  const qs = search.toString();
  redirect(`${legacyWorkspacePath(orgSlug, legacyPath)}${qs ? `?${qs}` : ""}`);
}
