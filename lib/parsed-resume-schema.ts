import { z } from "zod";
import {
  MAX_ACHIEVEMENT_TITLE_CHARS,
  MAX_CUSTOM_ITEM_FIELDS,
  MAX_CUSTOM_JSON_BYTES,
  MAX_CUSTOM_JSON_DEPTH,
  MAX_CUSTOM_SECTION_ITEMS,
  MAX_CUSTOM_SECTIONS,
  MAX_EMAIL_CHARS,
  MAX_LONG_TEXT_CHARS,
  MAX_PHONE_CHARS,
  MAX_SECTION_ROWS,
  MAX_SHORT_LABEL_CHARS,
  MAX_SKILL_FIELD_CHARS,
  MAX_SKILLS,
  MAX_STORED_URL_CHARS,
  MAX_TECH_STACK_ITEM_CHARS,
  MAX_TECH_STACK_ITEMS,
  normalizeOptionalEmail,
  normalizeOptionalPhone,
  normalizeOptionalStoredUrl,
  normalizeRequiredLabel,
  normalizeLongText,
} from "@/lib/content-policy";
import type { SectionKey } from "@/features/templates/section-labels";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SECTION_KEYS = [
  "about",
  "projects",
  "experience",
  "education",
  "skills",
  "certifications",
  "achievements",
  "articles",
] as const satisfies readonly SectionKey[];

export class ResumeSchemaError extends Error {
  constructor(
    message: string,
    readonly issues: string[],
  ) {
    super(message);
    this.name = "ResumeSchemaError";
  }
}

function label(maxChars = MAX_SHORT_LABEL_CHARS) {
  return z
    .string()
    .max(maxChars)
    .superRefine((value, ctx) => {
      try {
        if (value.trim()) normalizeRequiredLabel(value, "Field", maxChars);
      } catch (error) {
        ctx.addIssue({
          code: "custom",
          message: error instanceof Error ? error.message : "Invalid label",
        });
      }
    });
}

function longText() {
  return z.string().superRefine((value, ctx) => {
    try {
      normalizeLongText(value, "Text");
    } catch (error) {
      ctx.addIssue({
        code: "custom",
        message: error instanceof Error ? error.message : "Invalid text",
      });
    }
  });
}

function optionalUrl() {
  return z
    .string()
    .max(MAX_STORED_URL_CHARS)
    .nullable()
    .superRefine((value, ctx) => {
      if (value == null) return;
      try {
        normalizeOptionalStoredUrl(value, "URL");
      } catch (error) {
        ctx.addIssue({
          code: "custom",
          message: error instanceof Error ? error.message : "Invalid URL",
        });
      }
    });
}

function optionalEmail() {
  return z
    .string()
    .max(MAX_EMAIL_CHARS)
    .nullable()
    .superRefine((value, ctx) => {
      if (value == null) return;
      try {
        normalizeOptionalEmail(value, "Email");
      } catch (error) {
        ctx.addIssue({
          code: "custom",
          message: error instanceof Error ? error.message : "Invalid email",
        });
      }
    });
}

function optionalPhone() {
  return z
    .string()
    .max(MAX_PHONE_CHARS)
    .nullable()
    .superRefine((value, ctx) => {
      if (value == null) return;
      try {
        normalizeOptionalPhone(value, "Phone");
      } catch (error) {
        ctx.addIssue({
          code: "custom",
          message: error instanceof Error ? error.message : "Invalid phone",
        });
      }
    });
}

const dateOrNull = z.union([z.string().regex(DATE), z.null()]);

const descriptionNodeSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("heading"), text: label(MAX_SHORT_LABEL_CHARS) }).strict(),
  z.object({ type: z.literal("paragraph"), text: longText() }).strict(),
  z
    .object({
      type: z.literal("list"),
      items: z.array(longText()).max(MAX_SECTION_ROWS),
    })
    .strict(),
]);

export const resumeDescriptionSchema = z.union([
  longText(),
  z.array(z.string().max(MAX_LONG_TEXT_CHARS)).max(MAX_SECTION_ROWS),
  z.array(descriptionNodeSchema).max(MAX_SECTION_ROWS),
]);

const customValueSchema: z.ZodType<unknown> = z.lazy(() =>
  z.union([
    z.string().max(MAX_LONG_TEXT_CHARS),
    z.number().finite(),
    z.boolean(),
    z.null(),
    z.array(customValueSchema).max(MAX_CUSTOM_SECTION_ITEMS),
    z
      .record(z.string().max(MAX_SHORT_LABEL_CHARS), customValueSchema)
      .refine((value) => Object.keys(value).length <= MAX_CUSTOM_ITEM_FIELDS, {
        message: `Custom item fields must contain at most ${MAX_CUSTOM_ITEM_FIELDS} keys`,
      }),
  ]),
);

function jsonDepth(value: unknown): number {
  if (Array.isArray(value)) {
    return value.length ? 1 + Math.max(...value.map((item) => jsonDepth(item))) : 1;
  }
  if (value && typeof value === "object") {
    const nested = Object.values(value);
    return nested.length ? 1 + Math.max(...nested.map((item) => jsonDepth(item))) : 1;
  }
  return 0;
}

export const parsedResumeSchema = z
  .object({
    name: label(),
    headline: label(),
    summary: longText(),
    contact: z
      .object({
        email: optionalEmail(),
        phone: optionalPhone(),
        websiteUrl: optionalUrl(),
        location: z.string().max(MAX_SHORT_LABEL_CHARS).nullable(),
      })
      .strict(),
    socialProfiles: z
      .array(
        z
          .object({
            platform: z.enum([
              "github",
              "linkedin",
              "twitter",
              "instagram",
              "medium",
              "dribbble",
              "leetcode",
              "unknown",
            ]),
            url: optionalUrl(),
            username: z.string().max(MAX_SHORT_LABEL_CHARS).nullable(),
          })
          .strict(),
      )
      .max(MAX_SECTION_ROWS),
    experiences: z
      .array(
        z
          .object({
            company: label(),
            role: label(),
            description: resumeDescriptionSchema,
            startDate: dateOrNull,
            endDate: dateOrNull,
            location: z.string().max(MAX_SHORT_LABEL_CHARS).nullable(),
          })
          .strict(),
      )
      .max(MAX_SECTION_ROWS),
    education: z
      .array(
        z
          .object({
            institution: label(),
            degree: label(),
            field: z.string().max(MAX_SHORT_LABEL_CHARS).nullable(),
            startDate: dateOrNull,
            endDate: dateOrNull,
            gpa: z.string().max(MAX_SHORT_LABEL_CHARS).nullable(),
          })
          .strict(),
      )
      .max(MAX_SECTION_ROWS),
    skills: z
      .array(
        z
          .object({
            name: label(MAX_SKILL_FIELD_CHARS),
            category: label(MAX_SKILL_FIELD_CHARS),
          })
          .strict(),
      )
      .max(MAX_SKILLS),
    projects: z
      .array(
        z
          .object({
            title: label(),
            description: resumeDescriptionSchema,
            techStack: z.array(label(MAX_TECH_STACK_ITEM_CHARS)).max(MAX_TECH_STACK_ITEMS),
            liveUrl: optionalUrl(),
            sourceUrl: optionalUrl(),
          })
          .strict(),
      )
      .max(MAX_SECTION_ROWS),
    achievements: z.array(label(MAX_ACHIEVEMENT_TITLE_CHARS)).max(MAX_SECTION_ROWS),
    certifications: z
      .array(
        z
          .object({
            name: label(),
            issuer: label(),
            issueDate: dateOrNull,
            url: optionalUrl(),
          })
          .strict(),
      )
      .max(MAX_SECTION_ROWS),
    sectionLabels: z
      .object(
        Object.fromEntries(
          SECTION_KEYS.map((key) => [key, label().optional()]),
        ) as Record<(typeof SECTION_KEYS)[number], z.ZodOptional<ReturnType<typeof label>>>,
      )
      .strict()
      .optional(),
    customSections: z
      .array(
        z
          .object({
            sectionType: label(),
            label: label(),
            items: z
              .array(z.record(z.string().max(MAX_SHORT_LABEL_CHARS), customValueSchema))
              .max(MAX_CUSTOM_SECTION_ITEMS),
          })
          .strict()
          .superRefine((section, ctx) => {
            if (jsonDepth(section.items) > MAX_CUSTOM_JSON_DEPTH) {
              ctx.addIssue({
                code: "custom",
                message: `Custom section items must not exceed ${MAX_CUSTOM_JSON_DEPTH} levels`,
              });
            }
            if (
              new TextEncoder().encode(JSON.stringify(section.items)).byteLength
              > MAX_CUSTOM_JSON_BYTES
            ) {
              ctx.addIssue({
                code: "custom",
                message: `Custom section items must be at most ${MAX_CUSTOM_JSON_BYTES} bytes`,
              });
            }
          }),
      )
      .max(MAX_CUSTOM_SECTIONS),
  })
  .strict();

export type ParsedResumeModel = z.infer<typeof parsedResumeSchema>;

export function parseResumeModel(raw: unknown): ParsedResumeModel {
  const result = parsedResumeSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join(".") : "resume";
      return `${path}: ${issue.message}`;
    });
    throw new ResumeSchemaError(
      "Parsed resume did not match the required schema",
      issues,
    );
  }
  return result.data;
}
