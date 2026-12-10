import Elysia, { t } from "elysia";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { isAdminEmail } from "@/lib/admin";
import {
  createAdminBlogPost,
  deleteAdminBlogPost,
  getAdminBlogPostById,
  listAdminBlogPosts,
  updateAdminBlogPost,
} from "@/features/blog/lib/admin-store";
import {
  adminEmailAudienceWhere,
  audienceForTemplateName,
} from "@/lib/admin-email-audience";
import { getAutomatedEmailDemos, wrapEmailHtmlIfNeeded } from "@/lib/email-templates";
import {
  renderTemplatePlaceholders,
  sendEmailBatch,
  type SendEmailInput,
} from "@/lib/email";
import { csvFilename, portfoliosToCsv } from "@/lib/portfolio-export-csv";
import {
  applyManualGrants,
  isValidEmail,
  manualGrantStatus,
  normalizeEmail,
  normalizeRedeemCode,
  parseEmailList,
  toCsv,
} from "@/lib/complimentary-pro";

async function requireAdminFromRequest(request: Request): Promise<
  | { ok: true; email: string; userId: string }
  | { ok: false; status: 401 | 403; error: string }
> {
  const session = await getSession(request);
  const email = session?.email ?? null;
  const userId = session?.userId ?? null;

  if (!email || !userId) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  if (!isAdminEmail(email)) {
    return { ok: false, status: 403, error: "Forbidden" };
  }

  return { ok: true, email, userId };
}

const blogPostSchema = z.object({
  slug: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(200),
  date: z.string().trim().min(1).max(32),
  description: z.string().trim().min(1).max(500),
  keyword: z.string().trim().min(1).max(120),
  cover: z.string().trim().max(2000).nullable().optional(),
  author: z.string().trim().max(160).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  content: z.string().trim().min(1).max(200_000),
  draft: z.boolean().optional(),
});

const createTemplateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  subject: z.string().trim().min(1).max(200),
  bodyHtml: z.string().trim().min(1).max(200_000),
});

const updateTemplateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  subject: z.string().trim().min(1).max(200).optional(),
  bodyHtml: z.string().trim().min(1).max(200_000).optional(),
});

const MAX_RECIPIENTS = 200;
const MAX_USER_LIST = 200;

const sendSchema = z.object({
  subject: z.string().trim().min(1).max(200),
  bodyHtml: z.string().trim().min(1).max(200_000),
  templateId: z.string().uuid().optional().nullable(),
  emails: z.array(z.string().email()).max(MAX_RECIPIENTS).optional(),
  userIds: z.array(z.string().uuid()).max(MAX_RECIPIENTS).optional(),
});

const grantSchema = z
  .object({
    emails: z.array(z.string()).max(500).optional(),
    emailText: z.string().max(100_000).optional(),
    durationMonths: z.number().int().positive().max(120).optional().nullable(),
    endsAt: z.string().datetime().optional().nullable(),
    note: z.string().trim().max(2000).optional().nullable(),
  })
  .refine(
    (value) =>
      (value.durationMonths != null && value.durationMonths > 0) ||
      Boolean(value.endsAt),
    { message: "Provide durationMonths or endsAt" },
  );

const createRedeemCodeSchema = z.object({
  code: z.string().trim().min(3).max(64),
  label: z.string().trim().max(200).optional().nullable(),
  durationMonths: z.number().int().positive().max(120),
  maxRedemptions: z.number().int().positive().max(1_000_000).optional().nullable(),
  expiresAt: z.string().datetime().optional().nullable(),
  allowedEmails: z.array(z.string()).max(5_000).optional(),
  allowedEmailText: z.string().max(500_000).optional(),
});

const patchRedeemCodeSchema = z.object({
  active: z.boolean().optional(),
  label: z.string().trim().max(200).optional().nullable(),
  allowedEmailText: z.string().max(500_000).optional(),
  allowedEmails: z.array(z.string()).max(5_000).optional(),
  replaceAllowedEmails: z.boolean().optional(),
});

function collectGrantEmails(input: {
  emails?: string[];
  emailText?: string;
}): { emails: string[]; invalid: string[] } {
  const emails = new Set<string>();
  const invalid: string[] = [];

  for (const raw of input.emails ?? []) {
    const email = normalizeEmail(raw);
    if (isValidEmail(email)) emails.add(email);
    else if (raw.trim()) invalid.push(raw.trim());
  }

  if (input.emailText?.trim()) {
    const parsed = parseEmailList(input.emailText);
    for (const email of parsed.emails) emails.add(email);
    invalid.push(...parsed.invalid);
  }

  return { emails: [...emails], invalid };
}

function collectAllowedEmails(input: {
  allowedEmails?: string[];
  allowedEmailText?: string;
}): { emails: string[]; invalid: string[] } {
  const emails = new Set<string>();
  const invalid: string[] = [];

  for (const raw of input.allowedEmails ?? []) {
    const email = normalizeEmail(raw);
    if (isValidEmail(email)) emails.add(email);
    else if (raw.trim()) invalid.push(raw.trim());
  }

  if (input.allowedEmailText?.trim()) {
    const parsed = parseEmailList(input.allowedEmailText);
    for (const email of parsed.emails) emails.add(email);
    invalid.push(...parsed.invalid);
  }

  return { emails: [...emails], invalid };
}

const DEFAULT_TEMPLATE_NAMES = [
  "Welcome (on signup)",
  "No portfolio reminder",
  "Unpublished reminder",
  "Portfolio published",
] as const;

function revalidateBlog(slug?: string) {
  revalidatePath("/blog");
  revalidatePath("/blog/rss.xml");
  revalidatePath("/sitemap.xml");
  if (slug) revalidatePath(`/blog/${slug}`);
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

async function ensureDefaultTemplates() {
  const existing = await prisma.emailTemplate.findMany({
    where: { name: { in: [...DEFAULT_TEMPLATE_NAMES] } },
    select: { name: true },
  });
  const existingNames = new Set(existing.map((row) => row.name));
  const missing = getAutomatedEmailDemos("{{name}}", { preview: false }).filter(
    (demo) => !existingNames.has(demo.label),
  );
  if (missing.length === 0) return;

  await prisma.emailTemplate.createMany({
    data: missing.map((demo) => ({
      name: demo.label,
      subject: demo.subject,
      bodyHtml: demo.html,
    })),
  });
}

const sectionInclude = {
  user: {
    select: {
      id: true,
      name: true,
      email: true,
      avatar: true,
    },
  },
  experiences: { orderBy: { sortOrder: "asc" as const } },
  educations: { orderBy: { sortOrder: "asc" as const } },
  skills: { orderBy: { sortOrder: "asc" as const } },
  projects: { orderBy: { sortOrder: "asc" as const } },
  articles: { orderBy: { sortOrder: "asc" as const } },
  socialProfiles: true,
  certifications: { orderBy: { sortOrder: "asc" as const } },
  achievements: { orderBy: { sortOrder: "asc" as const } },
  customSections: { orderBy: { sortOrder: "asc" as const } },
} as const;

function parsePublishedFilter(
  value: string | undefined,
): "all" | "true" | "false" | null {
  if (value == null || value === "" || value === "all") return "all";
  if (value === "true") return "true";
  if (value === "false") return "false";
  return null;
}

export const admin = new Elysia({ prefix: "/admin" })
  .onError(({ code, error, request, set }) => {
    if (code === "VALIDATION" || code === "NOT_FOUND" || code === "PARSE") return;
    console.error(
      `[admin] ${request.method} ${new URL(request.url).pathname} failed`,
      error,
    );
    set.status = 500;
    return { error: "Something went wrong. Please try again." };
  })
  .get("/me", async (ctx) => {
    const result = await requireAdminFromRequest(ctx.request);
    if (!result.ok) {
      ctx.set.status = result.status;
      return { error: result.error };
    }
    return { ok: true, email: result.email };
  })
  .get("/blog", async (ctx) => {
    const result = await requireAdminFromRequest(ctx.request);
    if (!result.ok) {
      ctx.set.status = result.status;
      return { error: result.error };
    }
    const posts = await listAdminBlogPosts();
    return { posts };
  })
  .post("/blog", async (ctx) => {
    const result = await requireAdminFromRequest(ctx.request);
    if (!result.ok) {
      ctx.set.status = result.status;
      return { error: result.error };
    }

    const parsed = blogPostSchema.safeParse(ctx.body);
    if (!parsed.success) {
      ctx.set.status = 400;
      return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
    }

    try {
      const post = await createAdminBlogPost(parsed.data);
      revalidateBlog(post.slug);
      ctx.set.status = 201;
      return { post };
    } catch (error) {
      const code =
        error && typeof error === "object" && "code" in error
          ? String((error as { code?: string }).code)
          : "";
      if (code === "P2002") {
        ctx.set.status = 409;
        return { error: "A post with this slug already exists" };
      }
      const message =
        error instanceof Error ? error.message : "Could not create post";
      ctx.set.status = 400;
      return { error: message };
    }
  })
  .get("/blog/:id", async (ctx) => {
    const result = await requireAdminFromRequest(ctx.request);
    if (!result.ok) {
      ctx.set.status = result.status;
      return { error: result.error };
    }

    const post = await getAdminBlogPostById(ctx.params.id);
    if (!post) {
      ctx.set.status = 404;
      return { error: "Not found" };
    }
    return { post };
  })
  .put("/blog/:id", async (ctx) => {
    const result = await requireAdminFromRequest(ctx.request);
    if (!result.ok) {
      ctx.set.status = result.status;
      return { error: result.error };
    }

    const existing = await getAdminBlogPostById(ctx.params.id);
    if (!existing) {
      ctx.set.status = 404;
      return { error: "Not found" };
    }

    const parsed = blogPostSchema.safeParse(ctx.body);
    if (!parsed.success) {
      ctx.set.status = 400;
      return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
    }

    try {
      const post = await updateAdminBlogPost(ctx.params.id, parsed.data);
      revalidateBlog(existing.slug);
      if (post.slug !== existing.slug) revalidateBlog(post.slug);
      return { post };
    } catch (error) {
      const code =
        error && typeof error === "object" && "code" in error
          ? String((error as { code?: string }).code)
          : "";
      if (code === "P2002") {
        ctx.set.status = 409;
        return { error: "A post with this slug already exists" };
      }
      const message =
        error instanceof Error ? error.message : "Could not update post";
      ctx.set.status = 400;
      return { error: message };
    }
  })
  .delete("/blog/:id", async (ctx) => {
    const result = await requireAdminFromRequest(ctx.request);
    if (!result.ok) {
      ctx.set.status = result.status;
      return { error: result.error };
    }

    const existing = await getAdminBlogPostById(ctx.params.id);
    if (!existing) {
      ctx.set.status = 404;
      return { error: "Not found" };
    }

    await deleteAdminBlogPost(ctx.params.id);
    revalidateBlog(existing.slug);
    return { ok: true };
  })
  .get(
    "/emails/logs",
    async (ctx) => {
      const result = await requireAdminFromRequest(ctx.request);
      if (!result.ok) {
        ctx.set.status = result.status;
        return { error: result.error };
      }

      const take = Math.min(
        100,
        Math.max(1, Number(ctx.query.limit ?? "50") || 50),
      );
      const type = ctx.query.type?.trim();

      const logs = await prisma.emailSendLog.findMany({
        where: type ? { type } : undefined,
        orderBy: { createdAt: "desc" },
        take,
        include: {
          user: { select: { id: true, name: true, email: true } },
          campaign: { select: { id: true, subject: true } },
        },
      });

      return { logs };
    },
    {
      query: t.Object({
        limit: t.Optional(t.String()),
        type: t.Optional(t.String()),
      }),
    },
  )
  .get(
    "/emails/users",
    async (ctx) => {
      const result = await requireAdminFromRequest(ctx.request);
      if (!result.ok) {
        ctx.set.status = result.status;
        return { error: result.error };
      }

      const q = ctx.query.q?.trim() ?? "";
      const template = ctx.query.template?.trim() ?? "";
      const take = Math.min(
        MAX_USER_LIST,
        Math.max(1, Number(ctx.query.limit ?? "30") || 30),
      );

      const filters = [];
      if (q) {
        filters.push({
          OR: [
            { email: { contains: q, mode: "insensitive" as const } },
            { name: { contains: q, mode: "insensitive" as const } },
          ],
        });
      }
      const audience = adminEmailAudienceWhere(audienceForTemplateName(template));
      if (audience) filters.push(audience);

      const where = filters.length > 0 ? { AND: filters } : undefined;

      const [users, total] = await Promise.all([
        prisma.user.findMany({
          where,
          select: {
            id: true,
            name: true,
            email: true,
            createdAt: true,
            portfolio: { select: { id: true, isPublished: true } },
          },
          orderBy: { createdAt: "desc" },
          take,
        }),
        prisma.user.count({ where }),
      ]);

      return { users, total };
    },
    {
      query: t.Object({
        q: t.Optional(t.String()),
        template: t.Optional(t.String()),
        limit: t.Optional(t.String()),
      }),
    },
  )
  .get("/emails/templates", async (ctx) => {
    const result = await requireAdminFromRequest(ctx.request);
    if (!result.ok) {
      ctx.set.status = result.status;
      return { error: result.error };
    }

    await ensureDefaultTemplates();

    const templates = await prisma.emailTemplate.findMany({
      orderBy: { updatedAt: "desc" },
    });

    return {
      templates,
      defaults: DEFAULT_TEMPLATE_NAMES,
    };
  })
  .post("/emails/templates", async (ctx) => {
    const result = await requireAdminFromRequest(ctx.request);
    if (!result.ok) {
      ctx.set.status = result.status;
      return { error: result.error };
    }

    const parsed = createTemplateSchema.safeParse(ctx.body);
    if (!parsed.success) {
      ctx.set.status = 400;
      return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
    }

    const template = await prisma.emailTemplate.create({
      data: parsed.data,
    });

    ctx.set.status = 201;
    return { template };
  })
  .patch("/emails/templates/:id", async (ctx) => {
    const result = await requireAdminFromRequest(ctx.request);
    if (!result.ok) {
      ctx.set.status = result.status;
      return { error: result.error };
    }

    const parsed = updateTemplateSchema.safeParse(ctx.body);
    if (!parsed.success) {
      ctx.set.status = 400;
      return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
    }

    if (Object.keys(parsed.data).length === 0) {
      ctx.set.status = 400;
      return { error: "No fields to update" };
    }

    try {
      const template = await prisma.emailTemplate.update({
        where: { id: ctx.params.id },
        data: parsed.data,
      });
      return { template };
    } catch {
      ctx.set.status = 404;
      return { error: "Template not found" };
    }
  })
  .delete("/emails/templates/:id", async (ctx) => {
    const result = await requireAdminFromRequest(ctx.request);
    if (!result.ok) {
      ctx.set.status = result.status;
      return { error: result.error };
    }

    try {
      await prisma.emailTemplate.delete({ where: { id: ctx.params.id } });
      return { ok: true };
    } catch {
      ctx.set.status = 404;
      return { error: "Template not found" };
    }
  })
  .post("/emails/send", async (ctx) => {
    const admin = await requireAdminFromRequest(ctx.request);
    if (!admin.ok) {
      ctx.set.status = admin.status;
      return { error: admin.error };
    }

    const parsed = sendSchema.safeParse(ctx.body);
    if (!parsed.success) {
      ctx.set.status = 400;
      return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
    }

    const { subject, bodyHtml, templateId, emails = [], userIds = [] } =
      parsed.data;

    const usersFromIds =
      userIds.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, email: true, name: true },
          })
        : [];

    const recipientMap = new Map<
      string,
      { email: string; name: string; userId: string | null }
    >();

    for (const user of usersFromIds) {
      recipientMap.set(normalizeEmail(user.email), {
        email: user.email,
        name: user.name,
        userId: user.id,
      });
    }

    for (const raw of emails) {
      const email = normalizeEmail(raw);
      if (!recipientMap.has(email)) {
        recipientMap.set(email, {
          email,
          name: email.split("@")[0] ?? "there",
          userId: null,
        });
      }
    }

    const unresolvedEmails = [...recipientMap.values()]
      .filter((r) => !r.userId)
      .map((r) => r.email);

    if (unresolvedEmails.length > 0) {
      const matched = await prisma.user.findMany({
        where: { email: { in: unresolvedEmails } },
        select: { id: true, email: true, name: true },
      });
      for (const user of matched) {
        recipientMap.set(normalizeEmail(user.email), {
          email: user.email,
          name: user.name,
          userId: user.id,
        });
      }
    }

    const recipients = [...recipientMap.values()];
    if (recipients.length === 0) {
      ctx.set.status = 400;
      return { error: "Add at least one recipient." };
    }
    if (recipients.length > MAX_RECIPIENTS) {
      ctx.set.status = 400;
      return { error: `Max ${MAX_RECIPIENTS} recipients per request.` };
    }

    const campaign = await prisma.emailCampaign.create({
      data: {
        templateId: templateId || null,
        subject,
        bodyHtml,
        status: "sending",
        createdByEmail: admin.email,
      },
    });

    const inputs: SendEmailInput[] = recipients.map((recipient) => ({
      to: recipient.email,
      subject: renderTemplatePlaceholders(subject, {
        name: recipient.name,
        email: recipient.email,
      }),
      html: wrapEmailHtmlIfNeeded(
        renderTemplatePlaceholders(bodyHtml, {
          name: recipient.name,
          email: recipient.email,
        }),
        { title: subject },
      ),
      tags: [
        { name: "type", value: "blast" },
        { name: "campaign_id", value: campaign.id },
      ],
    }));

    const { results } = await sendEmailBatch(inputs, {
      idempotencyKey: `blast-${campaign.id}`,
    });

    await prisma.emailSendLog.createMany({
      data: recipients.map((recipient, index) => {
        const sendResult = results[index] ?? {
          id: null,
          error: "Unknown send error",
        };
        return {
          userId: recipient.userId,
          toEmail: recipient.email,
          type: "blast",
          campaignId: campaign.id,
          resendId: sendResult.id,
          status: sendResult.error ? "failed" : "sent",
          error: sendResult.error,
        };
      }),
    });

    const sent = results.filter((sendResult) => !sendResult.error).length;
    const failed = recipients.length - sent;

    await prisma.emailCampaign.update({
      where: { id: campaign.id },
      data: { status: failed > 0 && sent === 0 ? "failed" : "sent" },
    });

    return {
      ok: true,
      campaignId: campaign.id,
      sent,
      failed,
      total: recipients.length,
    };
  })
  .get(
    "/portfolio-data",
    async (ctx) => {
      const result = await requireAdminFromRequest(ctx.request);
      if (!result.ok) {
        ctx.set.status = result.status;
        return { error: result.error };
      }

      const filter = parsePublishedFilter(ctx.query.isPublished);
      if (!filter) {
        ctx.set.status = 400;
        return { error: "isPublished must be true, false, or all." };
      }

      const rows = await prisma.portfolio.findMany({
        where:
          filter === "all" ? undefined : { isPublished: filter === "true" },
        orderBy: { updatedAt: "desc" },
        include: sectionInclude,
      });

      const portfolios = rows.map((portfolio) => {
        const {
          user,
          experiences,
          educations,
          skills,
          projects,
          articles,
          socialProfiles,
          certifications,
          achievements,
          customSections,
          ...profile
        } = portfolio;
        return {
          owner: user,
          profile,
          experiences,
          educations,
          skills,
          projects,
          articles,
          socialProfiles,
          certifications,
          achievements,
          customSections,
        };
      });

      const csv = portfoliosToCsv(portfolios);
      const filename = csvFilename(filter);

      return new Response(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store",
        },
      });
    },
    {
      query: t.Object({
        isPublished: t.Optional(t.String()),
      }),
    },
  )
  .get(
    "/grants",
    async (ctx) => {
      const result = await requireAdminFromRequest(ctx.request);
      if (!result.ok) {
        ctx.set.status = result.status;
        return { error: result.error };
      }

      const format = ctx.query.format;
      const limit = Math.min(
        500,
        Math.max(1, Number(ctx.query.limit ?? "100") || 100),
      );

      const grants = await prisma.manualGrant.findMany({
        orderBy: { grantedAt: "desc" },
        take: limit,
      });

      if (format === "csv") {
        const rows = [
          [
            "id",
            "email",
            "status",
            "durationMonths",
            "endsAt",
            "grantedBy",
            "grantedAt",
            "appliedAt",
            "resultingUntil",
            "note",
          ],
          ...grants.map((grant) => [
            grant.id,
            grant.email,
            manualGrantStatus(grant),
            grant.durationMonths?.toString() ?? "",
            grant.endsAt?.toISOString() ?? "",
            grant.grantedBy,
            grant.grantedAt.toISOString(),
            grant.appliedAt?.toISOString() ?? "",
            grant.resultingUntil?.toISOString() ?? "",
            grant.note ?? "",
          ]),
        ];

        return new Response(toCsv(rows), {
          status: 200,
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="manual-grants.csv"`,
          },
        });
      }

      return {
        grants: grants.map((grant) => ({
          id: grant.id,
          email: grant.email,
          status: manualGrantStatus(grant),
          durationMonths: grant.durationMonths,
          endsAt: grant.endsAt?.toISOString() ?? null,
          grantedBy: grant.grantedBy,
          grantedAt: grant.grantedAt.toISOString(),
          appliedAt: grant.appliedAt?.toISOString() ?? null,
          resultingUntil: grant.resultingUntil?.toISOString() ?? null,
          note: grant.note,
        })),
      };
    },
    {
      query: t.Object({
        format: t.Optional(t.String()),
        limit: t.Optional(t.String()),
      }),
    },
  )
  .post("/grants", async (ctx) => {
    const admin = await requireAdminFromRequest(ctx.request);
    if (!admin.ok) {
      ctx.set.status = admin.status;
      return { error: admin.error };
    }

    const parsed = grantSchema.safeParse(ctx.body);
    if (!parsed.success) {
      ctx.set.status = 400;
      return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
    }

    const { emails, invalid } = collectGrantEmails(parsed.data);
    if (emails.length === 0) {
      ctx.set.status = 400;
      return { error: "Provide at least one valid email", invalid };
    }

    const endsAt = parsed.data.endsAt ? new Date(parsed.data.endsAt) : null;
    if (endsAt && Number.isNaN(endsAt.getTime())) {
      ctx.set.status = 400;
      return { error: "Invalid endsAt" };
    }

    const results = await applyManualGrants({
      emails,
      durationMonths: parsed.data.durationMonths,
      endsAt,
      grantedBy: admin.email,
      note: parsed.data.note,
    });

    return { results, invalid };
  })
  .get("/redeem-codes", async (ctx) => {
    const result = await requireAdminFromRequest(ctx.request);
    if (!result.ok) {
      ctx.set.status = result.status;
      return { error: result.error };
    }

    const codes = await prisma.redeemCode.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        _count: {
          select: { redemptions: true, allowedEmails: true },
        },
      },
    });

    return {
      codes: codes.map((code) => ({
        id: code.id,
        code: code.code,
        label: code.label,
        durationMonths: code.durationMonths,
        maxRedemptions: code.maxRedemptions,
        expiresAt: code.expiresAt?.toISOString() ?? null,
        active: code.active,
        createdAt: code.createdAt.toISOString(),
        redemptionCount: code._count.redemptions,
        allowedEmailCount: code._count.allowedEmails,
      })),
    };
  })
  .post("/redeem-codes", async (ctx) => {
    const result = await requireAdminFromRequest(ctx.request);
    if (!result.ok) {
      ctx.set.status = result.status;
      return { error: result.error };
    }

    const parsed = createRedeemCodeSchema.safeParse(ctx.body);
    if (!parsed.success) {
      ctx.set.status = 400;
      return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
    }

    const code = normalizeRedeemCode(parsed.data.code);
    const expiresAt = parsed.data.expiresAt
      ? new Date(parsed.data.expiresAt)
      : null;
    if (expiresAt && Number.isNaN(expiresAt.getTime())) {
      ctx.set.status = 400;
      return { error: "Invalid expiresAt" };
    }

    const { emails: allowedEmails, invalid } = collectAllowedEmails(parsed.data);

    try {
      const created = await prisma.redeemCode.create({
        data: {
          code,
          label: parsed.data.label?.trim() || null,
          durationMonths: parsed.data.durationMonths,
          maxRedemptions: parsed.data.maxRedemptions ?? null,
          expiresAt,
          active: true,
          allowedEmails:
            allowedEmails.length > 0
              ? {
                  create: allowedEmails.map((email) => ({ email })),
                }
              : undefined,
        },
        include: {
          _count: {
            select: { redemptions: true, allowedEmails: true },
          },
        },
      });

      return {
        code: {
          id: created.id,
          code: created.code,
          label: created.label,
          durationMonths: created.durationMonths,
          maxRedemptions: created.maxRedemptions,
          expiresAt: created.expiresAt?.toISOString() ?? null,
          active: created.active,
          createdAt: created.createdAt.toISOString(),
          redemptionCount: created._count.redemptions,
          allowedEmailCount: created._count.allowedEmails,
        },
        invalid,
      };
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        (error as { code?: string }).code === "P2002"
      ) {
        ctx.set.status = 409;
        return { error: "A code with that value already exists" };
      }
      throw error;
    }
  })
  .get(
    "/redeem-codes/:id",
    async (ctx) => {
      const result = await requireAdminFromRequest(ctx.request);
      if (!result.ok) {
        ctx.set.status = result.status;
        return { error: result.error };
      }

      const format = ctx.query.format;
      const code = await prisma.redeemCode.findUnique({
        where: { id: ctx.params.id },
        include: {
          allowedEmails: { orderBy: { email: "asc" } },
          redemptions: {
            orderBy: { redeemedAt: "desc" },
            include: {
              user: { select: { id: true, email: true, name: true } },
            },
          },
          _count: { select: { redemptions: true, allowedEmails: true } },
        },
      });

      if (!code) {
        ctx.set.status = 404;
        return { error: "Code not found" };
      }

      if (format === "csv") {
        const rows = [
          ["redemptionId", "userId", "email", "name", "redeemedAt"],
          ...code.redemptions.map((row) => [
            row.id,
            row.userId,
            row.user.email,
            row.user.name,
            row.redeemedAt.toISOString(),
          ]),
        ];
        return new Response(toCsv(rows), {
          status: 200,
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="redeem-${code.code}-redemptions.csv"`,
          },
        });
      }

      return {
        code: {
          id: code.id,
          code: code.code,
          label: code.label,
          durationMonths: code.durationMonths,
          maxRedemptions: code.maxRedemptions,
          expiresAt: code.expiresAt?.toISOString() ?? null,
          active: code.active,
          createdAt: code.createdAt.toISOString(),
          redemptionCount: code._count.redemptions,
          allowedEmailCount: code._count.allowedEmails,
          allowedEmails: code.allowedEmails.map((row) => row.email),
          redemptions: code.redemptions.map((row) => ({
            id: row.id,
            userId: row.userId,
            email: row.user.email,
            name: row.user.name,
            redeemedAt: row.redeemedAt.toISOString(),
          })),
        },
      };
    },
    {
      query: t.Object({
        format: t.Optional(t.String()),
      }),
    },
  )
  .patch("/redeem-codes/:id", async (ctx) => {
    const result = await requireAdminFromRequest(ctx.request);
    if (!result.ok) {
      ctx.set.status = result.status;
      return { error: result.error };
    }

    const parsed = patchRedeemCodeSchema.safeParse(ctx.body);
    if (!parsed.success) {
      ctx.set.status = 400;
      return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
    }

    const existing = await prisma.redeemCode.findUnique({
      where: { id: ctx.params.id },
      select: { id: true },
    });
    if (!existing) {
      ctx.set.status = 404;
      return { error: "Code not found" };
    }

    const allowedEmails = collectAllowedEmails(parsed.data).emails;

    const updated = await prisma.$transaction(async (tx) => {
      if (parsed.data.replaceAllowedEmails) {
        await tx.redeemCodeAllowedEmail.deleteMany({
          where: { codeId: ctx.params.id },
        });
        if (allowedEmails.length > 0) {
          await tx.redeemCodeAllowedEmail.createMany({
            data: allowedEmails.map((email) => ({
              codeId: ctx.params.id,
              email,
            })),
            skipDuplicates: true,
          });
        }
      } else if (allowedEmails.length > 0) {
        await tx.redeemCodeAllowedEmail.createMany({
          data: allowedEmails.map((email) => ({
            codeId: ctx.params.id,
            email,
          })),
          skipDuplicates: true,
        });
      }

      return tx.redeemCode.update({
        where: { id: ctx.params.id },
        data: {
          ...(parsed.data.active !== undefined
            ? { active: parsed.data.active }
            : {}),
          ...(parsed.data.label !== undefined
            ? { label: parsed.data.label?.trim() || null }
            : {}),
        },
        include: {
          _count: { select: { redemptions: true, allowedEmails: true } },
        },
      });
    });

    return {
      code: {
        id: updated.id,
        code: updated.code,
        label: updated.label,
        durationMonths: updated.durationMonths,
        maxRedemptions: updated.maxRedemptions,
        expiresAt: updated.expiresAt?.toISOString() ?? null,
        active: updated.active,
        createdAt: updated.createdAt.toISOString(),
        redemptionCount: updated._count.redemptions,
        allowedEmailCount: updated._count.allowedEmails,
      },
    };
  });
