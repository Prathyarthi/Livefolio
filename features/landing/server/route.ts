import Elysia from "elysia";
import { sendEmail } from "@/lib/email";
import { handleContactSales } from "@/lib/contact-sales";
import { siteConfig } from "@/lib/site";

export const contactSales = new Elysia({ prefix: "/contact-sales" })
  .onError(({ code, error, request, set }) => {
    if (code === "PARSE") {
      set.status = 400;
      return { error: "Invalid JSON" };
    }
    if (code === "VALIDATION" || code === "NOT_FOUND") return;
    console.error(
      `[contact-sales] ${request.method} ${new URL(request.url).pathname} failed`,
      error,
    );
    set.status = 500;
    return { error: "Something went wrong. Please try again." };
  })
  .post("/", async (ctx) => {
    const result = await handleContactSales(ctx.body, {
      to: siteConfig.supportEmail,
      send: sendEmail,
      // Set CONTACT_SALES_DRY_RUN=1 to validate without sending (local testing).
      dryRun: process.env.CONTACT_SALES_DRY_RUN === "1",
    });
    ctx.set.status = result.status;
    return result.body;
  });
