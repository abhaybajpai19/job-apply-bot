import { connection } from "next/server";

// Keep-alive endpoint (UptimeRobot / cron-job.org). Exposes nothing sensitive.
export async function GET() {
  await connection();
  return Response.json({ ok: true, time: new Date().toISOString() });
}
