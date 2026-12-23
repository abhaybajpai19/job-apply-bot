import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { runNowAction } from "../actions";
import { ActivityChart, HBarChart } from "@/components/charts";
import { ActionForm } from "@/components/client";
import { Badge, Card, Empty, PageHeader, Spinner, Stat, STATUS_LABEL, fmtDate, timeAgo } from "@/components/ui";
import { inSendWindow, sentTodayCount } from "@/lib/bot";
import { getAll } from "@/lib/config";
import { prisma } from "@/lib/db";
import { currentTime, dateKey, startOfTodayInTz } from "@/lib/util";

export default function DashboardPage() {
  return (
    <>
      <PageHeader title="Dashboard" subtitle="What happened today and how it's going overall" actions={<RunNow />} />
      <Suspense fallback={<Spinner />}>
        <Dashboard />
      </Suspense>
    </>
  );
}

function RunNow() {
  return (
    <div className="flex flex-wrap gap-2">
      <ActionForm action={runNowAction} submitLabel="Find jobs now" submitClassName="btn-primary">
        <input type="hidden" name="kind" value="discover" />
      </ActionForm>
      <ActionForm action={runNowAction} submitLabel="Check inbox" submitClassName="btn-secondary">
        <input type="hidden" name="kind" value="inbox" />
      </ActionForm>
    </div>
  );
}

async function Dashboard() {
  await connection();
  const cfg = await getAll();
  const tz = cfg.bot.timezone;
  const today = startOfTodayInTz(tz);
  const now = currentTime();
  const since30 = new Date(now - 29 * 86_400_000);

  const [
    foundToday,
    sentTodayN,
    failedToday,
    repliesToday,
    totalApps,
    statusGroups,
    queued,
    review,
    noEmail,
    recentApps,
    apps30,
    sourceGroups,
    lastRuns,
  ] = await Promise.all([
    prisma.job.count({ where: { createdAt: { gte: today }, status: { not: "SKIPPED" } } }),
    sentTodayCount(cfg),
    prisma.application.count({ where: { sentAt: { gte: today }, status: { in: ["FAILED", "BOUNCED"] } } }),
    prisma.application.count({ where: { repliedAt: { gte: today } } }),
    prisma.application.count({ where: { status: { not: "FAILED" } } }),
    prisma.application.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.job.count({ where: { status: "QUEUED" } }),
    prisma.job.count({ where: { status: "MATCHED" } }),
    prisma.job.count({ where: { status: "NO_EMAIL" } }),
    prisma.application.findMany({ orderBy: { sentAt: "desc" }, take: 8, include: { job: { select: { title: true, company: true } } } }),
    prisma.application.findMany({ where: { OR: [{ sentAt: { gte: since30 } }, { repliedAt: { gte: since30 } }] }, select: { sentAt: true, repliedAt: true, status: true } }),
    prisma.$queryRaw<{ source: string; n: bigint }[]>`SELECT j.source, COUNT(*)::bigint AS n FROM "Application" a JOIN "Job" j ON j.id = a."jobId" WHERE a.status <> 'FAILED' GROUP BY j.source ORDER BY n DESC`,
    prisma.runLog.findMany({ orderBy: { startedAt: "desc" }, take: 1 }),
  ]);

  const byStatus = Object.fromEntries(statusGroups.map((g) => [g.status, g._count._all])) as Record<string, number>;
  const replied = (byStatus.REPLIED ?? 0) + (byStatus.NEED_INFO ?? 0) + (byStatus.INTERVIEW ?? 0) + (byStatus.REJECTED ?? 0);
  const responseRate = totalApps ? Math.round((replied / totalApps) * 100) : 0;

  // 30-day chart
  const days: { day: string; sent: number; replies: number }[] = [];
  const idx = new Map<string, number>();
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now - i * 86_400_000);
    const k = dateKey(d, tz);
    idx.set(k, days.length);
    days.push({ day: new Date(d).toLocaleDateString("en-IN", { timeZone: tz, day: "2-digit", month: "short" }), sent: 0, replies: 0 });
  }
  for (const a of apps30) {
    if (a.status !== "FAILED" && a.sentAt >= since30) {
      const i = idx.get(dateKey(a.sentAt, tz));
      if (i !== undefined) days[i].sent++;
    }
    if (a.repliedAt && a.repliedAt >= since30) {
      const i = idx.get(dateKey(a.repliedAt, tz));
      if (i !== undefined) days[i].replies++;
    }
  }

  const statusData = ["SENT", "REPLIED", "NEED_INFO", "INTERVIEW", "REJECTED", "BOUNCED", "FAILED"]
    .map((s) => ({ name: STATUS_LABEL[s], value: byStatus[s] ?? 0 }))
    .filter((d) => d.value > 0);
  const sourceData = sourceGroups.map((s) => ({ name: s.source, value: Number(s.n) }));

  const setupMissing: string[] = [];
  if (!cfg.profile.fullName) setupMissing.push("Profile");
  if (!cfg.mail.smtpUser || !cfg.mail.smtpPass) setupMissing.push("SMTP mail settings");
  if ((await prisma.resume.count()) === 0) setupMissing.push("Resume upload");
  if ((await prisma.template.count()) === 0) setupMissing.push("Mail template");
  if (!cfg.keys.jsearchKey && !(cfg.keys.adzunaAppId && cfg.keys.adzunaAppKey)) setupMissing.push("Job API key (JSearch/Adzuna); until then only the remote boards are searched");

  const lastRun = lastRuns[0];

  return (
    <div className="space-y-6">
      {setupMissing.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <b>Setup incomplete:</b> {setupMissing.join(" · ")}.{" "}
          <Link href="/settings" className="underline">
            Settings
          </Link>{" "}
          /{" "}
          <Link href="/profile" className="underline">
            Profile
          </Link>
        </div>
      )}

      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Today</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="New matching jobs" value={foundToday} />
          <Stat label="Emails sent" value={`${sentTodayN} / ${cfg.bot.dailyLimit}`} tone="accent" hint="follow-ups included" />
          <Stat label="Failed / bounced" value={failedToday} tone={failedToday ? "bad" : "default"} />
          <Stat label="Replies" value={repliesToday} tone={repliesToday ? "good" : "default"} />
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Overall</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Stat label="Total applications" value={totalApps} />
          <Stat label="Response rate" value={`${responseRate}%`} hint={`${replied} replies`} tone="accent" />
          <Stat label="Interviews" value={byStatus.INTERVIEW ?? 0} tone="good" />
          <Stat label="Rejected" value={byStatus.REJECTED ?? 0} />
          <Stat label="Reply pending" value={byStatus.SENT ?? 0} hint="no response yet" />
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <Link href="/jobs?tab=MATCHED" className="card flex items-center justify-between px-4 py-3 hover:border-indigo-300">
          <span className="text-sm text-slate-600">Review pending</span>
          <span className="text-lg font-semibold text-violet-600">{review}</span>
        </Link>
        <Link href="/jobs?tab=QUEUED" className="card flex items-center justify-between px-4 py-3 hover:border-indigo-300">
          <span className="text-sm text-slate-600">Queued to send</span>
          <span className="text-lg font-semibold text-sky-600">{queued}</span>
        </Link>
        <Link href="/jobs?tab=NO_EMAIL" className="card flex items-center justify-between px-4 py-3 hover:border-indigo-300">
          <span className="text-sm text-slate-600">Manual apply (no email found)</span>
          <span className="text-lg font-semibold text-amber-600">{noEmail}</span>
        </Link>
      </div>

      <Card title="Last 30 days" description="Emails sent and replies received per day">
        <ActivityChart data={days} />
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card title="Application status">{statusData.length ? <HBarChart data={statusData} valueLabel="Applications" /> : <Empty>No applications yet</Empty>}</Card>
        <Card title="Applications by job source">{sourceData.length ? <HBarChart data={sourceData} valueLabel="Applications" /> : <Empty>No applications yet</Empty>}</Card>
      </div>

      <Card
        title="Recent applications"
        actions={
          <Link href="/applications" className="text-xs text-indigo-600 hover:underline">
            View all →
          </Link>
        }
      >
        {recentApps.length === 0 ? (
          <Empty>No emails sent yet</Empty>
        ) : (
          <div className="-m-5 overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-100">
                <tr>
                  <th className="th">Company</th>
                  <th className="th">Role</th>
                  <th className="th">Sent</th>
                  <th className="th">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentApps.map((a) => (
                  <tr key={a.id}>
                    <td className="td font-medium text-slate-900">{a.job.company}</td>
                    <td className="td">{a.job.title}</td>
                    <td className="td whitespace-nowrap text-slate-500">{fmtDate(a.sentAt, tz)}</td>
                    <td className="td">
                      <Badge status={a.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="text-xs text-slate-400">
        Bot {cfg.bot.enabled ? "ON" : "OFF"} · {inSendWindow(cfg) ? "send window open" : "send window closed"} ({cfg.bot.sendStartHour}:00–{cfg.bot.sendEndHour}:00) · next send{" "}
        {cfg.state.nextSendAt && new Date(cfg.state.nextSendAt) > new Date() ? fmtDate(cfg.state.nextSendAt, tz) : "ready"} · last discover {timeAgo(cfg.state.lastDiscoverAt)}
        {lastRun?.error ? <span className="text-red-500"> · last run error: {lastRun.error}</span> : null}
      </div>
    </div>
  );
}
