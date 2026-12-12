import Elysia from "elysia";
import { createOpenAI } from "@ai-sdk/openai";
import { createSyntuxHandler } from "getsyntux/server";
import spec from "@/lib/getsyntux/spec";
import { DEFAULT_OPENROUTER_MODEL, getOpenRouterApiKey } from "@/lib/openrouter";
import {
  AI_USER_CONTEXT_LIMIT_CHARS,
  guardAiRequest,
} from "@/lib/ai-request-guard";

export const syntux = new Elysia({ prefix: "/syntux" })
  .onError(({ code, error, request, set }) => {
    if (code === "PARSE") {
      set.status = 400;
      return { error: "Invalid JSON body" };
    }
    if (code === "VALIDATION" || code === "NOT_FOUND") return;
    console.error(
      `[syntux] ${request.method} ${new URL(request.url).pathname} failed`,
      error,
    );
    set.status = 500;
    return { error: "Something went wrong. Please try again." };
  })
  .post("/", async (ctx) => {
    try {
      const guard = await guardAiRequest(ctx.request);
      if (!guard.ok) return guard.response;

      let body: unknown;
      try {
        body = await guard.request.json();
      } catch {
        ctx.set.status = 400;
        return { error: "Invalid JSON body" };
      }

      if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body) ||
        !("value" in body)
      ) {
        ctx.set.status = 400;
        return { error: "Invalid request body" };
      }

      const hint = "hint" in body ? body.hint : undefined;
      if (hint !== undefined && typeof hint !== "string") {
        ctx.set.status = 400;
        return { error: "Hint must be a string" };
      }
      if (hint && hint.length > AI_USER_CONTEXT_LIMIT_CHARS) {
        ctx.set.status = 400;
        return {
          error: `Hint must be at most ${AI_USER_CONTEXT_LIMIT_CHARS} characters`,
        };
      }

      const openrouter = createOpenAI({
        apiKey: getOpenRouterApiKey(),
        baseURL: "https://openrouter.ai/api/v1",
        headers: {
          ...(process.env.OPENROUTER_HTTP_REFERER
            ? { "HTTP-Referer": process.env.OPENROUTER_HTTP_REFERER }
            : {}),
          ...(process.env.OPENROUTER_APP_TITLE
            ? { "X-OpenRouter-Title": process.env.OPENROUTER_APP_TITLE }
            : {}),
        },
      });

      const handler = createSyntuxHandler({
        model: openrouter(
          process.env.OPENROUTER_SYNTUX_MODEL ||
            process.env.OPENROUTER_CHAT_MODEL ||
            DEFAULT_OPENROUTER_MODEL,
        ),
        spec,
      });

      const headers = new Headers(guard.request.headers);
      headers.delete("content-length");
      return handler(
        new Request(guard.request.url, {
          method: "POST",
          headers,
          body: JSON.stringify(body),
          signal: guard.request.signal,
        }),
      );
    } catch (error) {
      console.error("[POST /api/syntux] Generation failed", error);
      ctx.set.status = 500;
      return { error: "Generation failed" };
    }
  });
