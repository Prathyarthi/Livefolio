import Elysia from "elysia";
import { sendEmail } from "@/lib/email";
import { handleContactSales } from "@/lib/contact-sales";
import { siteConfig } from "@/lib/site";

export const contactSales = new Elysia({ prefix: "/contact-sales" })
  .onError(({ code, error, request, set }) => {
    if (code === "VALIDATION" || code === "NOT_FOUND" || code === "PARSE") return;
    console.error(
      `[contact-sales] ${request.method} ${new URL(request.url).pathname} failed`,
      error,
    );
    set.status = 500;
    return { error: "Something went wrong. Please try again." };
  })
  .post("/", async (ctx) => {
    let body: unknown;
    try {
      body = await ctx.request.json();
    } catch {
      ctx.set.status = 400;
      return { error: "Invalid JSON" };
    }

    const result = await handleContactSales(body, {
      to: siteConfig.supportEmail,
      send: sendEmail,
      // Set CONTACT_SALES_DRY_RUN=1 to validate without sending (local testing).
      dryRun: process.env.CONTACT_SALES_DRY_RUN === "1",
    });
    ctx.set.status = result.status;
    return result.body;
  });
