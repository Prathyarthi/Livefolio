import Elysia from "elysia";
import { getSession } from "@/lib/session";
import {
  extractTextAndQualityFromPdf,
  PdfExtractError,
  PdfLimitError,
} from "@/lib/pdf-extract";
import { ResumeSchemaError, structureResumeWithAi } from "@/lib/gemini";
import { prisma } from "@/lib/prisma";
import { getPlanLimitMessage, resolveAccessForUser } from "@/lib/entitlements";
import { enforceAiRateLimit } from "@/lib/ai-request-guard";
import { isR2Configured } from "@/lib/r2";
import { persistResumePdf, resumeDownloadUrl } from "@/features/uploads/server/stored-files";
import {
  isSignificantHiddenText,
  RESUME_REVIEW_MESSAGE,
  scanPromptInjection,
} from "@/lib/resume-injection";
import {
  RESUME_REVIEW_NONE,
  RESUME_REVIEW_PENDING,
} from "@/lib/resume-review";

const MAX_RESUME_FILE_BYTES = 10 * 1024 * 1024;

function timeoutFromEnv(name: string, fallbackMs: number) {
  const configured = Number(process.env[name]);
  return Number.isFinite(configured) && configured >= 1_000
    ? configured
    : fallbackMs;
}

const PDF_EXTRACTION_TIMEOUT_MS = timeoutFromEnv(
  "RESUME_PDF_EXTRACTION_TIMEOUT_MS",
  60_000,
);
const AI_PARSE_TIMEOUT_MS = timeoutFromEnv(
  "RESUME_AI_PARSE_TIMEOUT_MS",
  5 * 60_000,
);

class OperationTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OperationTimeoutError";
  }
}

async function withTimeout<T>(
  operation: Promise<T>,
  timeoutMs: number,
  message: string,
) {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () => reject(new OperationTimeoutError(message)),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

function hasPdfMagicBytes(buffer: Buffer) {
  return buffer.length >= 5
    && buffer.subarray(0, 5).toString("ascii") === "%PDF-";
}

async function storeResumeReview(
  userId: string,
  input: {
    hiddenTextFound: boolean;
    hiddenTextChars: number;
    injectionFlagged: boolean;
    pending: boolean;
    reason: string | null;
  },
) {
  const portfolio = await prisma.portfolio.findUnique({
    where: { userId },
    select: { id: true },
  });
  if (!portfolio) return;
  await prisma.portfolio.update({
    where: { id: portfolio.id },
    data: {
      resumeHiddenTextFound: input.hiddenTextFound,
      resumeHiddenTextChars: input.hiddenTextChars,
      resumeInjectionFlagged: input.injectionFlagged,
      resumeReviewStatus: input.pending ? RESUME_REVIEW_PENDING : RESUME_REVIEW_NONE,
      resumeReviewReason: input.reason,
      resumeReviewedAt: input.pending ? null : undefined,
    },
  });
}

export const resume = new Elysia({ prefix: "/resume" })
  .post("/parse", async (ctx) => {
    const session = await getSession(ctx.request);
    if (!session) {
      ctx.set.status = 401;
      return { error: "Unauthorized" };
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
    });
    if (!user) {
      ctx.set.status = 404;
      return { error: "User not found" };
    }

    const access = resolveAccessForUser(user);
    if (!access.canUseImports) {
      ctx.set.status = 403;
      return {
        error: getPlanLimitMessage(access),
        code: "PLAN_LIMITED",
        access,
      };
    }

    // Elysia already parses multipart/form-data into ctx.body before the handler runs.
    // Reading ctx.request.formData() again throws in production (body stream is single-use).
    const fileEntry = (ctx.body as { file?: unknown } | null)?.file;
    const file = Array.isArray(fileEntry) ? fileEntry[0] : fileEntry;

    if (!file || !(file instanceof File)) {
      ctx.set.status = 400;
      return { error: "No PDF file provided" };
    }

    if (file.type !== "application/pdf") {
      ctx.set.status = 400;
      return { error: "File must be a PDF" };
    }

    if (file.size > MAX_RESUME_FILE_BYTES) {
      ctx.set.status = 413;
      return { error: "File size must be less than 10MB" };
    }

    try {
      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      if (!hasPdfMagicBytes(buffer)) {
        ctx.set.status = 400;
        return { error: "File content is not a valid PDF" };
      }

      const rateLimitResponse = await enforceAiRateLimit(
        ctx.request,
        session.userId,
      );
      if (rateLimitResponse) return rateLimitResponse;

      const { text: rawText, quality, metadataText } = await withTimeout(
        extractTextAndQualityFromPdf(buffer),
        PDF_EXTRACTION_TIMEOUT_MS,
        "PDF extraction timed out",
      );

      if (!rawText.trim()) {
        ctx.set.status = 400;
        return { error: "Could not extract text from PDF. The file may be image-based or empty." };
      }

      const injection = scanPromptInjection(`${rawText}\n${metadataText}`);
      const hiddenSignificant = isSignificantHiddenText({
        hiddenCharCount: quality.hiddenText.charCount,
        visibleCharCount: quality.charCount,
        hiddenItemCount: quality.hiddenText.itemCount,
      });
      const needsReview = injection.flagged || hiddenSignificant;

      if (needsReview) {
        await storeResumeReview(session.userId, {
          hiddenTextFound: quality.hiddenText.found,
          hiddenTextChars: quality.hiddenText.charCount,
          injectionFlagged: injection.flagged,
          pending: true,
          reason: injection.flagged ? "injection" : "hidden_text",
        });
        ctx.set.status = 422;
        return {
          error: RESUME_REVIEW_MESSAGE,
          code: "RESUME_REVIEW",
        };
      }

      const aiAbortController = new AbortController();
      const aiTimeout = setTimeout(
        () => aiAbortController.abort(),
        AI_PARSE_TIMEOUT_MS,
      );
      let parsed;
      try {
        parsed = await structureResumeWithAi(rawText, {
          quality,
          signal: aiAbortController.signal,
        });
      } finally {
        clearTimeout(aiTimeout);
      }

      await storeResumeReview(session.userId, {
        hiddenTextFound: quality.hiddenText.found,
        hiddenTextChars: quality.hiddenText.charCount,
        injectionFlagged: false,
        pending: false,
        reason: null,
      });

      let resumeUrl: string | undefined;
      if (isR2Configured()) {
        try {
          const stored = await persistResumePdf(session.userId, buffer);
          resumeUrl = resumeDownloadUrl(stored.id);
        } catch (persistError) {
          console.error("[POST /api/resume/parse] R2 persist failed", persistError);
        }
      }

      return { success: true, data: parsed, resumeUrl };
    } catch (error) {
      if (error instanceof PdfLimitError) {
        ctx.set.status = 400;
        return { error: error.message, code: error.code };
      }
      if (error instanceof PdfExtractError) {
        ctx.set.status = 400;
        return { error: error.message, code: error.code };
      }
      if (error instanceof ResumeSchemaError) {
        ctx.set.status = 422;
        return {
          error: "Could not parse this resume into a valid profile. Please upload a clean PDF.",
          code: "RESUME_SCHEMA",
        };
      }
      if (
        error instanceof OperationTimeoutError
        || (error instanceof Error && error.name === "AbortError")
      ) {
        ctx.set.status = 504;
        return { error: "Resume parsing timed out" };
      }

      console.error("[POST /api/resume/parse] Failed", error);
      ctx.set.status = 500;
      return { error: "Failed to parse resume" };
    }
  });
