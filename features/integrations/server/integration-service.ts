import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { derivedSecret, seal, unseal } from "@/lib/secret-box";
import { absoluteUrl } from "@/lib/seo";
import { stripRichTextToPlain } from "@/lib/rich-text";
import { ServiceError } from "@/lib/service-error";
import {
  MAX_INTEGRATIONS,
  addressProblem,
  slackText,
  type IntegrationKind,
} from "@/features/integrations/lib/integrations";
import { deliver, signature } from "@/features/integrations/server/deliver";
import { canManageOrganization, canManageWorkflows } from "@/features/organization/lib/permissions";
import { orgDashboardPath } from "@/features/organization/lib/paths";
import type { CompanyScope } from "@/features/organization/server/scope";
import { usesIntegration } from "@/features/workflows/lib/definition";

type Row = { id: string; kind: string; name: string; secret: string };

function assertAdmin(scope: CompanyScope) {
  if (!canManageOrganization(scope.role)) {
    throw new ServiceError(403, "Only owners and admins can change integrations");
  }
}

function checkedAddress(kind: IntegrationKind, raw: string) {
  const address = raw.trim();
  const problem = addressProblem(kind, address);
  if (problem) throw new ServiceError(400, problem);
  return address;
}

function checkedName(raw: string) {
  const name = raw.trim();
  if (!name) throw new ServiceError(400, "Enter a name");
  return name;
}

async function load(scope: CompanyScope, id: string) {
  assertAdmin(scope);
  const row = await prisma.orgIntegration.findFirst({
    where: { id, organizationId: scope.organizationId },
  });
  if (!row) throw new ServiceError(404, "Integration not found");
  return row;
}

async function workflowsUsing(organizationId: string, id: string) {
  const workflows = await prisma.workflow.findMany({
    where: { organizationId },
    select: { name: true, definition: true },
  });
  return workflows.filter((item) => usesIntegration(item.definition, id)).map((item) => item.name);
}

/** What the workflow editor can choose from. Never includes an address. */
export async function listIntegrations(scope: CompanyScope) {
  if (!canManageWorkflows(scope.role)) throw new ServiceError(403, "Forbidden");
  return prisma.orgIntegration.findMany({
    where: {
      organizationId: scope.organizationId,
      OR: [{ workspaceId: null }, { workspaceId: { in: scope.workspaceIds } }],
    },
    select: {
      id: true,
      kind: true,
      name: true,
      workspace: { select: { id: true, name: true } },
    },
    orderBy: [{ kind: "asc" }, { name: "asc" }],
  });
}

export async function addIntegration(
  scope: CompanyScope,
  input: { kind: IntegrationKind; name: string; address: string; workspaceId: string | null },
) {
  assertAdmin(scope);
  const name = checkedName(input.name);
  const address = checkedAddress(input.kind, input.address);
  if (input.workspaceId !== null && !scope.workspaceIds.includes(input.workspaceId)) {
    throw new ServiceError(404, "Workspace not found");
  }
  const { organizationId } = scope;
  if ((await prisma.orgIntegration.count({ where: { organizationId } })) >= MAX_INTEGRATIONS) {
    throw new ServiceError(400, `You can have up to ${MAX_INTEGRATIONS} integrations`);
  }
  const id = randomUUID();
  await prisma.orgIntegration.create({
    data: {
      id,
      organizationId,
      workspaceId: input.workspaceId,
      kind: input.kind,
      name,
      secret: seal(address, id),
    },
  });
  return id;
}

/** Without an address, the current one stays. */
export async function updateIntegration(
  scope: CompanyScope,
  id: string,
  input: { name: string; address?: string },
) {
  const row = await load(scope, id);
  await prisma.orgIntegration.update({
    where: { id },
    data: {
      name: checkedName(input.name),
      ...(input.address?.trim()
        ? { secret: seal(checkedAddress(row.kind as IntegrationKind, input.address), id) }
        : {}),
    },
  });
}

export async function removeIntegration(scope: CompanyScope, id: string) {
  await load(scope, id);
  const [first, ...others] = await workflowsUsing(scope.organizationId, id);
  if (first) {
    const more = others.length > 0 ? ` and ${others.length} more` : "";
    throw new ServiceError(409, `${first}${more} still sends to this. Change that workflow first.`);
  }
  await prisma.orgIntegration.delete({ where: { id } });
}

/** What the receiver of a webhook needs to check our signature. */
export async function getSigningSecret(scope: CompanyScope, id: string) {
  const row = await load(scope, id);
  if (row.kind !== "webhook") throw new ServiceError(404, "Integration not found");
  return derivedSecret(row.id);
}

async function send(
  row: Row,
  payload: Record<string, unknown>,
  options: { deliveryId: string; retry?: boolean },
) {
  const address = unseal(row.secret, row.id);
  if (!address) {
    throw new ServiceError(409, `The address of ${row.name} can't be read. Enter it again.`);
  }
  const headers: Record<string, string> =
    row.kind === "webhook"
      ? {
          "x-livefolio-delivery": options.deliveryId,
          "x-livefolio-signature": signature(derivedSecret(row.id), payload),
        }
      : {};
  const problem = await deliver(address, payload, { headers, retry: options.retry });
  if (problem) throw new ServiceError(409, `${row.name} ${problem}`);
}

export async function testIntegration(scope: CompanyScope, id: string) {
  const row = await load(scope, id);
  const name = stripRichTextToPlain(scope.organization.name);
  const url = absoluteUrl(orgDashboardPath(scope.organization.slug));
  const payload =
    row.kind === "slack"
      ? {
          text: slackText({
            message: "Test from Livefolio. This channel is connected.",
            job: { title: name, url },
            candidate: null,
          }),
        }
      : { test: true, sentAt: new Date().toISOString(), company: { name } };
  await send(row, payload, { deliveryId: randomUUID(), retry: false });
}

/** Sends from a workflow, after checking the job may use this integration. */
export async function sendFromWorkflow(input: {
  integrationId: string;
  kind: IntegrationKind;
  organizationId: string;
  workspaceId: string;
  deliveryId: string;
  payload: Record<string, unknown>;
}): Promise<string> {
  const row = await prisma.orgIntegration.findFirst({
    where: {
      id: input.integrationId,
      kind: input.kind,
      organizationId: input.organizationId,
      OR: [{ workspaceId: null }, { workspaceId: input.workspaceId }],
    },
  });
  if (!row) throw new ServiceError(409, "This integration isn't available for the job anymore");
  await send(row, input.payload, { deliveryId: input.deliveryId });
  return row.name;
}
