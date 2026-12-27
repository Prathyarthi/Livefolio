import Elysia, { t } from "elysia";
import { toErrorResponse } from "@/lib/service-error";
import {
  decideSuggestion,
  deleteAgent,
  getAgent,
  getJobAgents,
  listAgents,
  saveAgent,
  setAgentEnabled,
  startAgent,
} from "@/features/agents/server/agent-service";
import { loadCompanyScope } from "@/features/organization/server/scope";

const agentBody = {
  body: t.Object({
    name: t.String({ maxLength: 80 }),
    description: t.String({ maxLength: 200 }),
    enabled: t.Boolean(),
    workspaceId: t.Nullable(t.String({ maxLength: 64 })),
    // Checked in full by checkConfig.
    config: t.Any(),
  }),
};

export const agents = new Elysia({ prefix: "/agents" })
  .onError(({ error, set }) => {
    const refusal = toErrorResponse(error);
    if (!refusal) return;
    set.status = refusal.status;
    return refusal.body;
  })

  .get("/org/:orgSlug", async ({ request, params }) => {
    const scope = await loadCompanyScope(request, params.orgSlug);
    return { agents: await listAgents(scope) };
  })

  .post(
    "/org/:orgSlug",
    async ({ request, params, body }) => {
      const scope = await loadCompanyScope(request, params.orgSlug);
      return { id: await saveAgent(scope, body) };
    },
    agentBody,
  )

  .get("/org/:orgSlug/id/:id", async ({ request, params }) => {
    const scope = await loadCompanyScope(request, params.orgSlug);
    return getAgent(scope, params.id);
  })

  .get("/org/:orgSlug/job/:jobId", async ({ request, params }) => {
    const scope = await loadCompanyScope(request, params.orgSlug);
    return getJobAgents(scope, params.jobId);
  })

  .put(
    "/org/:orgSlug/id/:id",
    async ({ request, params, body }) => {
      const scope = await loadCompanyScope(request, params.orgSlug);
      return { id: await saveAgent(scope, body, params.id) };
    },
    agentBody,
  )

  .patch(
    "/org/:orgSlug/id/:id",
    async ({ request, params, body }) => {
      const scope = await loadCompanyScope(request, params.orgSlug);
      await setAgentEnabled(scope, params.id, body.enabled);
      return { ok: true };
    },
    { body: t.Object({ enabled: t.Boolean() }) },
  )

  .delete("/org/:orgSlug/id/:id", async ({ request, params }) => {
    const scope = await loadCompanyScope(request, params.orgSlug);
    await deleteAgent(scope, params.id);
    return { ok: true };
  })

  .post(
    "/org/:orgSlug/id/:id/run",
    async ({ request, params, body }) => {
      const scope = await loadCompanyScope(request, params.orgSlug);
      await startAgent(scope, params.id, body);
      return { ok: true };
    },
    {
      body: t.Object({
        jobId: t.Optional(t.String({ maxLength: 64 })),
        workspaceId: t.Optional(t.String({ maxLength: 64 })),
      }),
    },
  )

  .post(
    "/org/:orgSlug/suggestions/:id",
    async ({ request, params, body }) => {
      const scope = await loadCompanyScope(request, params.orgSlug);
      await decideSuggestion(scope, params.id, body.accept);
      return { ok: true };
    },
    { body: t.Object({ accept: t.Boolean() }) },
  );
