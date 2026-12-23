import { NextResponse, type NextRequest } from "next/server";
import { runCycle } from "@/lib/bot";
import { timingSafeEqualStr } from "@/lib/auth";

export const maxDuration = 300;

/**
 * Have cron-job.org / GitHub Actions / Vercel Cron call this every 10-15 minutes:
 *   GET /api/cron?key=CRON_SECRET     or the header  Authorization: Bearer CRON_SECRET
 */
async function handle(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET env is not set" }, { status: 500 });
  const given = request.nextUrl.searchParams.get("key") ?? request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!timingSafeEqualStr(given, secret)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const result = await runCycle({ forceDiscover: request.nextUrl.searchParams.get("discover") === "1" });
  return NextResponse.json(result);
}

export const GET = handle;
export const POST = handle;
