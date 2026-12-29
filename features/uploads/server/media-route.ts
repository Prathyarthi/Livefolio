import Elysia, { t } from "elysia";
import { publicImageKeyFromUrl } from "@/lib/public-image";
import { getR2PublicBaseUrl, headObject, readObject } from "@/lib/r2";
import {
  hasImageMagicBytes,
  isImageContentType,
  MAX_PROFILE_PHOTO_BYTES,
  normalizeUploadContentType,
} from "@/lib/uploads";

export const media = new Elysia({ prefix: "/media" })
  .onError(({ code, error, request, set }) => {
    if (code === "VALIDATION" || code === "NOT_FOUND" || code === "PARSE") return;
    console.error(
      `[media] ${request.method} ${new URL(request.url).pathname} failed`,
      error,
    );
    set.status = 500;
    return { error: "Something went wrong. Please try again." };
  })
  .get(
    "/texture",
    async (ctx) => {
      const rawUrl =
        typeof ctx.query.url === "string" ? ctx.query.url.trim() : "";
      const base = getR2PublicBaseUrl();
      if (!rawUrl || !base) {
        ctx.set.status = 404;
        return { error: "Not found" };
      }

      const key = publicImageKeyFromUrl(rawUrl, base);
      if (!key) {
        ctx.set.status = 404;
        return { error: "Not found" };
      }

      const meta = await headObject(key);
      const contentType = normalizeUploadContentType(
        meta?.contentType?.split(";")[0] ?? "",
      );
      if (
        !meta?.contentLength ||
        meta.contentLength > MAX_PROFILE_PHOTO_BYTES ||
        !isImageContentType(contentType)
      ) {
        ctx.set.status = 404;
        return { error: "Not found" };
      }

      const object = await readObject(key);
      if (!object || object.body.byteLength > MAX_PROFILE_PHOTO_BYTES) {
        ctx.set.status = 404;
        return { error: "Not found" };
      }

      const bytes = Buffer.from(object.body);
      const sniffed = isImageContentType(object.contentType)
        ? object.contentType
        : contentType;
      if (!hasImageMagicBytes(bytes, sniffed)) {
        ctx.set.status = 404;
        return { error: "Not found" };
      }

      return new Response(bytes, {
        headers: {
          "Content-Type": sniffed,
          "Content-Length": String(bytes.byteLength),
          "Cache-Control": "public, max-age=31536000, immutable",
          "X-Content-Type-Options": "nosniff",
        },
      });
    },
    {
      query: t.Object({
        url: t.Optional(t.String()),
      }),
    },
  );
