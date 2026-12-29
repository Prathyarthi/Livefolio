import Elysia, { t } from "elysia";
import { toErrorResponse } from "@/lib/service-error";
import {
  addIntegration,
  getSigningSecret,
  listIntegrations,
  removeIntegration,
  testIntegration,
  updateIntegration,
} from "@/features/integrations/server/integration-service";
import { loadCompanyScope } from "@/features/organization/server/scope";

const name = t.String({ maxLength: 60 });
const address = t.String({ maxLength: 2000 });

export const orgIntegrations = new Elysia({ prefix: "/integrations" })
  .onError(({ error, set }) => {
    const refusal = toErrorResponse(error);
    if (!refusal) return;
    set.status = refusal.status;
    return refusal.body;
  })

  .get("/org/:orgSlug", async ({ request, params }) => {
    const scope = await loadCompanyScope(request, params.orgSlug);
    return { integrations: await listIntegrations(scope) };
  })

  .post(
    "/org/:orgSlug",
    async ({ request, params, body }) => {
      const scope = await loadCompanyScope(request, params.orgSlug);
      return { id: await addIntegration(scope, body) };
    },
    {
      body: t.Object({
        kind: t.Union([t.Literal("slack"), t.Literal("webhook")]),
        name,
        address,
        workspaceId: t.Nullable(t.String({ maxLength: 64 })),
      }),
    },
  )

  .patch(
    "/org/:orgSlug/id/:id",
    async ({ request, params, body }) => {
      const scope = await loadCompanyScope(request, params.orgSlug);
      await updateIntegration(scope, params.id, body);
      return { ok: true };
    },
    { body: t.Object({ name, address: t.Optional(address) }) },
  )

  .delete("/org/:orgSlug/id/:id", async ({ request, params }) => {
    const scope = await loadCompanyScope(request, params.orgSlug);
    await removeIntegration(scope, params.id);
    return { ok: true };
  })

  .get("/org/:orgSlug/id/:id/secret", async ({ request, params }) => {
    const scope = await loadCompanyScope(request, params.orgSlug);
    return { secret: await getSigningSecret(scope, params.id) };
  })

  .post("/org/:orgSlug/id/:id/test", async ({ request, params }) => {
    const scope = await loadCompanyScope(request, params.orgSlug);
    await testIntegration(scope, params.id);
    return { ok: true };
  });
