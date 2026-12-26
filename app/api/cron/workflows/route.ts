import { NextResponse } from "next/server";
import { runDueWorkflows } from "@/features/workflows/server/engine";

export const maxDuration = 300;

/** Runs mostly start right after the change that caused them. This picks up waits, reminders and retries. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 503 });
  }
  if (req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ handled: await runDueWorkflows() });
}
