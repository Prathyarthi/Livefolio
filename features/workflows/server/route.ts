import Elysia, { t } from "elysia";
import { toErrorResponse } from "@/lib/service-error";
import { loadCompanyScope } from "@/features/organization/server/scope";
import {
  decideApproval,
  deleteWorkflow,
  getJobWorkflows,
  getWorkflow,
  listMyApprovals,
  listWorkflows,
  retryRun,
  saveWorkflow,
  setWorkflowEnabled,
  startWorkflow,
  stopRun,
} from "@/features/workflows/server/workflow-service";

const workflowBody = {
  body: t.Object({
    name: t.String({ maxLength: 80 }),
    enabled: t.Boolean(),
    workspaceId: t.Nullable(t.String({ maxLength: 64 })),
    // Checked in full by checkDefinition.
    definition: t.Any(),
  }),
};

export const workflows = new Elysia({ prefix: "/workflows" })
  .onError(({ error, set }) => {
    const refusal = toErrorResponse(error);
    if (!refusal) return;
    set.status = refusal.status;
    return refusal.body;
  })

  .get("/org/:orgSlug", async ({ request, params }) => {
    const scope = await loadCompanyScope(request, params.orgSlug);
    return { workflows: await listWorkflows(scope) };
  })

  .post(
    "/org/:orgSlug",
    async ({ request, params, body }) => {
      const scope = await loadCompanyScope(request, params.orgSlug);
      return { id: await saveWorkflow(scope, body) };
    },
    workflowBody,
  )

  .get("/org/:orgSlug/id/:id", async ({ request, params }) => {
    const scope = await loadCompanyScope(request, params.orgSlug);
    return getWorkflow(scope, params.id);
  })

  .put(
    "/org/:orgSlug/id/:id",
    async ({ request, params, body }) => {
      const scope = await loadCompanyScope(request, params.orgSlug);
      return { id: await saveWorkflow(scope, body, params.id) };
    },
    workflowBody,
  )

  .patch(
    "/org/:orgSlug/id/:id",
    async ({ request, params, body }) => {
      const scope = await loadCompanyScope(request, params.orgSlug);
      await setWorkflowEnabled(scope, params.id, body.enabled);
      return { ok: true };
    },
    { body: t.Object({ enabled: t.Boolean() }) },
  )

  .delete("/org/:orgSlug/id/:id", async ({ request, params }) => {
    const scope = await loadCompanyScope(request, params.orgSlug);
    await deleteWorkflow(scope, params.id);
    return { ok: true };
  })

  .get("/org/:orgSlug/job/:jobId", async ({ request, params }) => {
    const scope = await loadCompanyScope(request, params.orgSlug);
    return getJobWorkflows(scope, params.jobId);
  })

  .post(
    "/org/:orgSlug/job/:jobId",
    async ({ request, params, body }) => {
      const scope = await loadCompanyScope(request, params.orgSlug);
      await startWorkflow(scope, params.jobId, body.workflowId);
      return { ok: true };
    },
    { body: t.Object({ workflowId: t.String({ maxLength: 64 }) }) },
  )

  .get("/org/:orgSlug/approvals", async ({ request, params }) => {
    const scope = await loadCompanyScope(request, params.orgSlug);
    return { approvals: await listMyApprovals(scope) };
  })

  .post(
    "/org/:orgSlug/approvals/:id",
    async ({ request, params, body }) => {
      const scope = await loadCompanyScope(request, params.orgSlug);
      await decideApproval(scope, params.id, body);
      return { ok: true };
    },
    {
      body: t.Object({
        approve: t.Boolean(),
        note: t.Optional(t.Nullable(t.String({ maxLength: 1000 }))),
      }),
    },
  )

  .post("/org/:orgSlug/runs/:id/stop", async ({ request, params }) => {
    const scope = await loadCompanyScope(request, params.orgSlug);
    await stopRun(scope, params.id);
    return { ok: true };
  })

  .post("/org/:orgSlug/runs/:id/retry", async ({ request, params }) => {
    const scope = await loadCompanyScope(request, params.orgSlug);
    await retryRun(scope, params.id);
    return { ok: true };
  });
