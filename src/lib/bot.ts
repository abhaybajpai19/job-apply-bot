import "server-only";
import type { Job } from "@/generated/prisma/client";
import { aiMatchJob, type AiMatch } from "./ai";
import { anthropicKeyOf, getAll, saveSection, type AllConfig } from "./config";
import { prisma } from "./db";
import { extractEmails, hunterFind } from "./email-finder";
import { checkInbox, type ReplyEvent } from "./inbox";
import { withLock } from "./lock";
import { sendMail } from "./mailer";
import { keywordScore, preFilter } from "./match";
import { telegram } from "./notify";
import { fetchAllJobs } from "./sources";
import { buildVars, pickByTags, render } from "./template";
import { errMsg, normalize, nowInTz, randomBetween, startOfTodayInTz, truncate } from "./util";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/* =========================== DISCOVER =========================== */

export type DiscoverSummary = {
  fetched: number;
  new: number;
  skipped: number;
  matched: number;
  queued: number;
  noEmail: number;
  aiCalls: number;
  sourceErrors: Record<string, string>;
  perSource: Record<string, number>;
};

export async function discover(cfg: AllConfig): Promise<DiscoverSummary> {
  const { search, keys, profile, bot } = cfg;
  const summary: DiscoverSummary = { fetched: 0, new: 0, skipped: 0, matched: 0, queued: 0, noEmail: 0, aiCalls: 0, sourceErrors: {}, perSource: {} };

  const results = await fetchAllJobs(search, keys);
  const all = results.flatMap((r) => {
    if (r.error) summary.sourceErrors[r.source] = r.error;
    summary.perSource[r.source] = r.jobs.length;
    return r.jobs;
  });
  summary.fetched = all.length;

  // Same company + same title = same job (even across sources)
  const keyOf = (j: { company: string; title: string }) => `ct:${normalize(j.company)}|${normalize(j.title)}`;
  const uniq = new Map<string, (typeof all)[number]>();
  for (const j of all) if (!uniq.has(keyOf(j))) uniq.set(keyOf(j), j);
  const existing = new Set(
    (await prisma.job.findMany({ where: { dedupeKey: { in: [...uniq.keys()] } }, select: { dedupeKey: true } })).map((j) => j.dedupeKey),
  );
  const fresh = [...uniq.entries()].filter(([k]) => !existing.has(k)).slice(0, search.maxJobsPerRun);
  summary.new = fresh.length;
  if (fresh.length === 0) return summary;

  const apiKey = anthropicKeyOf(keys);
  const resumes = await prisma.resume.findMany({ select: { id: true, text: true, tags: true, isDefault: true } });
  const cooldownSince = new Date(Date.now() - bot.companyCooldownDays * DAY);

  for (const [dedupeKey, raw] of fresh) {
    const base = {
      dedupeKey,
      source: raw.source,
      externalId: raw.externalId,
      title: truncate(raw.title, 300),
      company: truncate(raw.company, 200),
      companyDomain: raw.companyDomain,
      location: raw.location,
      remote: raw.remote,
      description: raw.description,
      url: raw.url,
      postedAt: raw.postedAt,
    };

    const pf = preFilter(raw, search, profile);
    if (!pf.ok) {
      await prisma.job.create({ data: { ...base, status: "SKIPPED", skipReason: pf.reason } });
      summary.skipped++;
      continue;
    }

    const kw = keywordScore(raw, search, profile);
    let score = kw.score;
    let reason = kw.reason;
    let matched = kw.matched;
    let ai: AiMatch | null = null;

    if (apiKey && kw.score >= search.aiMinKeywordScore) {
      try {
        summary.aiCalls++;
        const resume = pickByTags(resumes, `${raw.title}\n${raw.description}`);
        ai = await aiMatchJob({ apiKey, model: keys.aiModel, profile, resumeText: resume?.text ?? "", job: raw });
        score = ai.score;
        reason = ai.reason;
        matched = ai.matched_skills.length ? ai.matched_skills : kw.matched;
      } catch (e) {
        reason = `${kw.reason} · AI error: ${truncate(errMsg(e), 120)}`;
      }
    }

    if (score < search.minScore || (ai && !ai.should_apply && score < search.minScore + 10)) {
      await prisma.job.create({
        data: { ...base, score, matchReason: reason, matchedSkills: matched, status: "SKIPPED", skipReason: `Low match (${score})` },
      });
      summary.skipped++;
      continue;
    }

    // ---- Find the HR email ----
    let email: string | null = null;
    let emailSource: string | null = null;
    let hrName = ai?.hr_name ?? null;
    const fromJd = extractEmails(`${ai?.contact_email ?? ""}\n${raw.description}`);
    if (fromJd.length) {
      email = fromJd[0];
      emailSource = "jd";
    } else if (keys.hunterKey) {
      try {
        const h = await hunterFind({ apiKey: keys.hunterKey, domain: raw.companyDomain, company: raw.company });
        if (h) {
          email = h.email;
          emailSource = "hunter";
          hrName = hrName ?? h.name;
        }
      } catch {
        /* Hunter failed: the job goes to the manual list */
      }
    }

    // ---- Company cooldown: don't email the same company / address again ----
    if (email || raw.company) {
      const recent = await prisma.application.findFirst({
        where: {
          sentAt: { gte: cooldownSince },
          OR: [...(email ? [{ toEmail: email }] : []), { job: { company: { equals: raw.company, mode: "insensitive" as const } } }],
        },
        select: { id: true },
      });
      if (recent) {
        await prisma.job.create({
          data: { ...base, score, matchReason: reason, matchedSkills: matched, email, emailSource, hrName, status: "SKIPPED", skipReason: "Already applied to this company recently" },
        });
        summary.skipped++;
        continue;
      }
    }

    const status = !email ? "NO_EMAIL" : bot.reviewMode ? "MATCHED" : "QUEUED";
    await prisma.job.create({
      data: { ...base, score, matchReason: reason, matchedSkills: matched, aiIntro: ai?.intro ?? null, email, emailSource, hrName, status },
    });
    if (status === "NO_EMAIL") summary.noEmail++;
    else if (status === "MATCHED") summary.matched++;
    else summary.queued++;
  }
  return summary;
}

/* =========================== COMPOSE + SEND =========================== */

export async function composeForJob(job: Job, cfg: AllConfig) {
  const [templates, resumes] = await Promise.all([
    prisma.template.findMany(),
    prisma.resume.findMany({ select: { id: true, name: true, fileName: true, mimeType: true, tags: true, isDefault: true } }),
  ]);
  const text = `${job.title}\n${job.description}`;
  const template = pickByTags(templates, text);
  if (!template) throw new Error("No mail template found. Create one on the Templates page");
  const resume = pickByTags(resumes, text);
  const vars = buildVars({
    profile: cfg.profile,
    job,
    aiIntro: cfg.bot.aiPersonalize ? job.aiIntro : null,
    signature: cfg.mail.signature,
  });
  return {
    subject: render(template.subject, vars),
    body: render(template.body, vars),
    templateName: template.name,
    resume,
  };
}

export async function sendJob(jobId: string, cfg: AllConfig, opts: { toOverride?: string } = {}) {
  const job = await prisma.job.findUniqueOrThrow({ where: { id: jobId } });
  const to = (opts.toOverride ?? job.email ?? "").trim();
  if (!to) throw new Error("This job has no email address");
  if (job.status === "APPLIED") throw new Error("Already applied to this job");

  const mail = await composeForJob(job, cfg);
  const resumeFile = mail.resume ? await prisma.resume.findUnique({ where: { id: mail.resume.id }, select: { data: true, fileName: true, mimeType: true } }) : null;

  try {
    const { messageId } = await sendMail(cfg.mail, {
      to,
      subject: mail.subject,
      body: mail.body,
      attachment: resumeFile ? { filename: resumeFile.fileName, content: Buffer.from(resumeFile.data), contentType: resumeFile.mimeType } : null,
    });
    await prisma.$transaction([
      prisma.application.create({
        data: { jobId: job.id, toEmail: to, subject: mail.subject, body: mail.body, resumeId: mail.resume?.id ?? null, templateName: mail.templateName, messageId, status: "SENT" },
      }),
      prisma.job.update({ where: { id: job.id }, data: { status: "APPLIED", email: to } }),
    ]);
    return { ok: true as const, to, subject: mail.subject };
  } catch (e) {
    await prisma.$transaction([
      prisma.application.create({
        data: { jobId: job.id, toEmail: to, subject: mail.subject, body: mail.body, resumeId: mail.resume?.id ?? null, templateName: mail.templateName, status: "FAILED", error: truncate(errMsg(e), 500) },
      }),
      prisma.job.update({ where: { id: job.id }, data: { status: "FAILED" } }),
    ]);
    throw e;
  }
}

async function sendFollowUp(appId: string, cfg: AllConfig) {
  const app = await prisma.application.findUniqueOrThrow({ where: { id: appId }, include: { job: true } });
  const vars = buildVars({ profile: cfg.profile, job: app.job, signature: cfg.mail.signature, originalSubject: app.subject });
  const subject = render(cfg.bot.followUpSubject, vars);
  const body = render(cfg.bot.followUpBody, vars);
  await sendMail(cfg.mail, { to: app.toEmail, subject, body, inReplyTo: app.messageId, references: app.messageId });
  await prisma.application.update({ where: { id: app.id }, data: { followUpCount: { increment: 1 }, lastFollowUpAt: new Date() } });
  return { to: app.toEmail, subject };
}

export async function sentTodayCount(cfg: AllConfig): Promise<number> {
  const start = startOfTodayInTz(cfg.bot.timezone);
  const [apps, followUps] = await Promise.all([
    prisma.application.count({ where: { sentAt: { gte: start }, status: { not: "FAILED" } } }),
    prisma.application.count({ where: { lastFollowUpAt: { gte: start } } }),
  ]);
  return apps + followUps;
}

export function inSendWindow(cfg: AllConfig, d = new Date()): boolean {
  const { day, hour } = nowInTz(cfg.bot.timezone, d);
  return cfg.bot.sendDays.includes(day) && hour >= cfg.bot.sendStartHour && hour < cfg.bot.sendEndHour;
}

type SendTick = { action: "none" | "application" | "followup"; reason?: string; to?: string; subject?: string; error?: string };

/** At most 1 email per tick, so the gaps look human. */
async function sendTick(cfg: AllConfig): Promise<SendTick> {
  const { bot, state } = cfg;
  if (!bot.enabled) return { action: "none", reason: "Bot OFF" };
  if (!inSendWindow(cfg)) return { action: "none", reason: "Outside the send window" };
  if (state.nextSendAt && Date.now() < new Date(state.nextSendAt).getTime()) return { action: "none", reason: "Waiting for the gap timer" };
  if ((await sentTodayCount(cfg)) >= bot.dailyLimit) return { action: "none", reason: "Daily limit reached" };

  const scheduleNext = () =>
    saveSection("state", {
      lastSentAt: new Date().toISOString(),
      nextSendAt: new Date(Date.now() + randomBetween(bot.minGapMinutes, bot.maxGapMinutes) * 60_000).toISOString(),
    });

  // 1) Follow-ups that are due
  if (bot.followUpEnabled && bot.maxFollowUps > 0) {
    const due = new Date(Date.now() - bot.followUpAfterDays * DAY);
    const fu = await prisma.application.findFirst({
      where: {
        status: "SENT",
        messageId: { not: null },
        followUpCount: { lt: bot.maxFollowUps },
        OR: [{ followUpCount: 0, sentAt: { lte: due } }, { lastFollowUpAt: { lte: due } }],
      },
      orderBy: { sentAt: "asc" },
      select: { id: true },
    });
    if (fu) {
      try {
        const r = await sendFollowUp(fu.id, cfg);
        await scheduleNext();
        return { action: "followup", ...r };
      } catch (e) {
        // On failure, bump the count so we don't get stuck on this one
        await prisma.application.update({ where: { id: fu.id }, data: { followUpCount: { increment: 1 }, error: `Follow-up failed: ${truncate(errMsg(e), 300)}` } });
        return { action: "followup", error: errMsg(e) };
      }
    }
  }

  // 2) Next queued application (best score first)
  const job = await prisma.job.findFirst({ where: { status: "QUEUED" }, orderBy: [{ score: "desc" }, { createdAt: "asc" }], select: { id: true } });
  if (!job) return { action: "none", reason: "Queue is empty" };
  try {
    const r = await sendJob(job.id, cfg);
    await scheduleNext();
    return { action: "application", to: r.to, subject: r.subject };
  } catch (e) {
    await scheduleNext();
    return { action: "application", error: errMsg(e) };
  }
}

/* =========================== CYCLE =========================== */

export type CycleResult = {
  ran: boolean;
  discover?: DiscoverSummary | { skipped: string };
  send?: SendTick;
  inbox?: { scanned: number; replies: number } | { skipped: string } | { error: string };
  summarySent?: boolean;
  error?: string;
};

/** Call this from cron every 5-15 minutes. Each task runs on its own timer. */
export async function runCycle(opts: { forceDiscover?: boolean; forceInbox?: boolean } = {}): Promise<CycleResult> {
  const res = await withLock("cycle", 10 * 60_000, async () => {
    const log = await prisma.runLog.create({ data: { kind: "cycle" } });
    const out: CycleResult = { ran: true };
    try {
      let cfg = await getAll();

      // ---- Discover ----
      const lastDiscover = cfg.state.lastDiscoverAt ? new Date(cfg.state.lastDiscoverAt).getTime() : 0;
      const forcedOk = opts.forceDiscover && Date.now() - lastDiscover >= 60_000;
      if (forcedOk || (cfg.bot.enabled && Date.now() - lastDiscover >= cfg.search.discoverEveryHours * HOUR)) {
        await saveSection("state", { lastDiscoverAt: new Date().toISOString() });
        out.discover = await discover(cfg);
      } else {
        out.discover = { skipped: opts.forceDiscover ? "A search ran less than a minute ago" : cfg.bot.enabled ? "Not due yet" : "Bot OFF" };
      }

      // ---- Send ----
      cfg = await getAll();
      out.send = await sendTick(cfg);

      // ---- Inbox ----
      const lastInbox = cfg.state.lastInboxAt ? new Date(cfg.state.lastInboxAt).getTime() : 0;
      const imapReady = Boolean(cfg.mail.imapHost && cfg.mail.smtpUser && (cfg.mail.imapPass || cfg.mail.smtpPass));
      if (imapReady && (opts.forceInbox || Date.now() - lastInbox >= 20 * 60_000)) {
        try {
          const r = await checkInbox(cfg);
          out.inbox = { scanned: r.scanned, replies: r.events.length };
          await notifyReplies(cfg, r.events);
        } catch (e) {
          out.inbox = { error: errMsg(e) };
        }
      } else {
        out.inbox = { skipped: imapReady ? "Not due yet" : "IMAP not configured" };
      }

      // ---- Daily summary ----
      out.summarySent = await maybeDailySummary(cfg).catch(() => false);

      await saveSection("state", { lastRunAt: new Date().toISOString() });
      await prisma.runLog.update({ where: { id: log.id }, data: { finishedAt: new Date(), summary: out as object } });
      return out;
    } catch (e) {
      out.error = errMsg(e);
      await prisma.runLog.update({ where: { id: log.id }, data: { finishedAt: new Date(), ok: false, error: out.error, summary: out as object } });
      return out;
    }
  });
  return res ?? { ran: false, error: "The previous run is still in progress" };
}

async function notifyReplies(cfg: AllConfig, events: ReplyEvent[]) {
  if (!cfg.notify.alertOnReply) return;
  const icon: Record<string, string> = { INTERVIEW: "🎉", REJECTED: "❌", NEED_INFO: "📝", REPLIED: "💬", BOUNCED: "⚠️" };
  for (const e of events) {
    await telegram(cfg.notify, `${icon[e.status] ?? "📩"} ${e.status}: ${e.company} (${e.role})\nFrom: ${e.from}\n${e.summary}`).catch(() => {});
  }
}

async function maybeDailySummary(cfg: AllConfig): Promise<boolean> {
  const { notify, bot, state } = cfg;
  if (!notify.dailySummary || !notify.telegramBotToken || !notify.telegramChatId) return false;
  const { date, hour } = nowInTz(bot.timezone);
  if (hour < notify.summaryHour || state.lastSummaryDate === date) return false;

  const start = startOfTodayInTz(bot.timezone);
  const [found, sent, failed, replies, interviews, queued, review] = await Promise.all([
    prisma.job.count({ where: { createdAt: { gte: start } } }),
    prisma.application.count({ where: { sentAt: { gte: start }, status: { not: "FAILED" } } }),
    prisma.application.count({ where: { sentAt: { gte: start }, status: { in: ["FAILED", "BOUNCED"] } } }),
    prisma.application.count({ where: { repliedAt: { gte: start } } }),
    prisma.application.count({ where: { repliedAt: { gte: start }, status: "INTERVIEW" } }),
    prisma.job.count({ where: { status: "QUEUED" } }),
    prisma.job.count({ where: { status: "MATCHED" } }),
  ]);
  await telegram(
    notify,
    `📊 Daily summary (${date})\n🔎 Jobs found: ${found}\n📤 Applied: ${sent}\n⚠️ Failed/bounced: ${failed}\n💬 Replies: ${replies}\n🎉 Interviews: ${interviews}\n⏳ Queued: ${queued} · Pending review: ${review}`,
  );
  await saveSection("state", { lastSummaryDate: date });
  return true;
}
