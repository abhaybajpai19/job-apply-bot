"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { AppStatus } from "@/generated/prisma/enums";
import { testAi } from "@/lib/ai";
import { SESSION_COOKIE, sessionToken, timingSafeEqualStr } from "@/lib/auth";
import { composeForJob, runCycle, sendJob } from "@/lib/bot";
import { anthropicKeyOf, clearSecret, getAll, getSection, saveSection, type MailConfig, type SectionName } from "@/lib/config";
import { prisma } from "@/lib/db";
import { verifyImap } from "@/lib/inbox";
import { sendMail, verifySmtp } from "@/lib/mailer";
import { telegram } from "@/lib/notify";
import { pdfToText } from "@/lib/resume";
import { errMsg, splitList } from "@/lib/util";

export type ActionResult = { ok: boolean; message: string; data?: unknown } | null;

async function requireAuth() {
  const c = (await cookies()).get(SESSION_COOKIE)?.value ?? "";
  if (!c || !timingSafeEqualStr(c, await sessionToken())) throw new Error("Unauthorized");
}

async function guarded(fn: () => Promise<string | { message: string; data?: unknown }>): Promise<ActionResult> {
  try {
    await requireAuth();
    const r = await fn();
    refresh();
    return typeof r === "string" ? { ok: true, message: r } : { ok: true, ...r };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const num = (fd: FormData, k: string, d = 0) => {
  const n = Number(fd.get(k));
  return Number.isFinite(n) ? n : d;
};
const bool = (fd: FormData, k: string) => fd.get(k) === "on" || fd.get(k) === "true";
const list = (fd: FormData, k: string) => splitList(String(fd.get(k) ?? ""));

/* ---------------- Auth ---------------- */

export async function login(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const pw = str(fd, "password");
  const expected = process.env.ADMIN_PASSWORD ?? "";
  if (!expected || !timingSafeEqualStr(pw, expected)) return { ok: false, message: "Wrong password" };
  (await cookies()).set(SESSION_COOKIE, await sessionToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  const next = str(fd, "next");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

/* ---------------- Profile ---------------- */

export async function saveProfile(_p: ActionResult, fd: FormData) {
  return guarded(async () => {
    await saveSection("profile", {
      fullName: str(fd, "fullName"),
      email: str(fd, "email"),
      phone: str(fd, "phone"),
      linkedin: str(fd, "linkedin"),
      github: str(fd, "github"),
      portfolio: str(fd, "portfolio"),
      currentCompany: str(fd, "currentCompany"),
      currentRole: str(fd, "currentRole"),
      experienceYears: num(fd, "experienceYears"),
      currentCtc: str(fd, "currentCtc"),
      expectedCtc: str(fd, "expectedCtc"),
      noticePeriod: str(fd, "noticePeriod"),
      currentLocation: str(fd, "currentLocation"),
      hometown: str(fd, "hometown"),
      education: str(fd, "education"),
      primarySkills: list(fd, "primarySkills"),
      secondarySkills: list(fd, "secondarySkills"),
      bio: str(fd, "bio"),
      highlights: str(fd, "highlights"),
      openToRelocation: bool(fd, "openToRelocation"),
    });
    return "Profile saved";
  });
}

/* ---------------- Resumes ---------------- */

export async function uploadResume(_p: ActionResult, fd: FormData) {
  return guarded(async () => {
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose a PDF file");
    if (file.size > 5 * 1024 * 1024) throw new Error("The resume must be smaller than 5 MB");
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) throw new Error("Only PDF resumes are supported");
    const data = new Uint8Array(await file.arrayBuffer());
    let text = "";
    try {
      text = await pdfToText(data);
    } catch {
      text = "";
    }
    const count = await prisma.resume.count();
    await prisma.resume.create({
      data: {
        name: str(fd, "name") || file.name.replace(/\.pdf$/i, ""),
        fileName: file.name,
        mimeType: "application/pdf",
        data,
        text,
        tags: list(fd, "tags").map((t) => t.toLowerCase()),
        isDefault: count === 0,
      },
    });
    return text ? `Resume uploaded (${text.length} characters read)` : "Resume uploaded, but no text could be extracted (scanned PDF?). AI matching will be less accurate.";
  });
}

export async function updateResume(_p: ActionResult, fd: FormData) {
  return guarded(async () => {
    await prisma.resume.update({
      where: { id: str(fd, "id") },
      data: { name: str(fd, "name"), tags: list(fd, "tags").map((t) => t.toLowerCase()) },
    });
    return "Resume updated";
  });
}

export async function setDefaultResume(id: string) {
  return guarded(async () => {
    await prisma.$transaction([prisma.resume.updateMany({ data: { isDefault: false } }), prisma.resume.update({ where: { id }, data: { isDefault: true } })]);
    return "Default resume set";
  });
}

export async function deleteResume(id: string) {
  return guarded(async () => {
    await prisma.resume.delete({ where: { id } });
    return "Resume deleted";
  });
}

/* ---------------- Templates ---------------- */

export async function saveTemplate(_p: ActionResult, fd: FormData) {
  return guarded(async () => {
    const id = str(fd, "id");
    const data = {
      name: str(fd, "name") || "Untitled",
      subject: str(fd, "subject"),
      body: String(fd.get("body") ?? ""),
      tags: list(fd, "tags").map((t) => t.toLowerCase()),
    };
    if (!data.subject || !data.body.trim()) throw new Error("Both subject and body are required");
    if (id) await prisma.template.update({ where: { id }, data });
    else await prisma.template.create({ data: { ...data, isDefault: (await prisma.template.count()) === 0 } });
    return "Template saved";
  });
}

export async function setDefaultTemplate(id: string) {
  return guarded(async () => {
    await prisma.$transaction([prisma.template.updateMany({ data: { isDefault: false } }), prisma.template.update({ where: { id }, data: { isDefault: true } })]);
    return "Default template set";
  });
}

export async function deleteTemplate(id: string) {
  return guarded(async () => {
    await prisma.template.delete({ where: { id } });
    return "Template deleted";
  });
}

/* ---------------- Settings ---------------- */

export async function saveSearch(_p: ActionResult, fd: FormData) {
  return guarded(async () => {
    await saveSection("search", {
      keywords: list(fd, "keywords"),
      locations: list(fd, "locations"),
      includeRemote: bool(fd, "includeRemote"),
      country: str(fd, "country").toLowerCase() || "in",
      minExp: num(fd, "minExp"),
      maxExp: num(fd, "maxExp", 4),
      minScore: num(fd, "minScore", 70),
      aiMinKeywordScore: num(fd, "aiMinKeywordScore", 35),
      maxAgeDays: num(fd, "maxAgeDays", 7),
      skipKeywords: list(fd, "skipKeywords"),
      boostKeywords: list(fd, "boostKeywords"),
      blacklistCompanies: list(fd, "blacklistCompanies"),
      maxJobsPerRun: num(fd, "maxJobsPerRun", 40),
      discoverEveryHours: Math.max(1, num(fd, "discoverEveryHours", 6)),
      sources: {
        jsearch: bool(fd, "src_jsearch"),
        adzuna: bool(fd, "src_adzuna"),
        remotive: bool(fd, "src_remotive"),
        remoteok: bool(fd, "src_remoteok"),
      },
    });
    return "Search settings saved";
  });
}

export async function saveMail(_p: ActionResult, fd: FormData) {
  return guarded(async () => {
    await saveSection("mail", {
      smtpHost: str(fd, "smtpHost"),
      smtpPort: num(fd, "smtpPort", 465),
      smtpSecure: bool(fd, "smtpSecure"),
      smtpUser: str(fd, "smtpUser"),
      smtpPass: str(fd, "smtpPass").replace(/\s+/g, ""),
      fromName: str(fd, "fromName"),
      imapHost: str(fd, "imapHost"),
      imapPort: num(fd, "imapPort", 993),
      imapSecure: bool(fd, "imapSecure"),
      imapPass: str(fd, "imapPass").replace(/\s+/g, ""),
      cc: str(fd, "cc"),
      bccSelf: bool(fd, "bccSelf"),
      signature: String(fd.get("signature") ?? ""),
    });
    return "Mail settings saved";
  });
}

export async function saveBot(_p: ActionResult, fd: FormData) {
  return guarded(async () => {
    const minGap = Math.max(1, num(fd, "minGapMinutes", 4));
    await saveSection("bot", {
      enabled: bool(fd, "enabled"),
      reviewMode: bool(fd, "reviewMode"),
      dailyLimit: Math.max(1, Math.min(100, num(fd, "dailyLimit", 20))),
      minGapMinutes: minGap,
      maxGapMinutes: Math.max(minGap, num(fd, "maxGapMinutes", 12)),
      sendDays: fd.getAll("sendDays").map(Number).filter((n) => n >= 0 && n <= 6),
      sendStartHour: num(fd, "sendStartHour", 10),
      sendEndHour: num(fd, "sendEndHour", 18),
      timezone: str(fd, "timezone") || "Asia/Kolkata",
      aiPersonalize: bool(fd, "aiPersonalize"),
      companyCooldownDays: num(fd, "companyCooldownDays", 30),
      followUpEnabled: bool(fd, "followUpEnabled"),
      followUpAfterDays: Math.max(1, num(fd, "followUpAfterDays", 5)),
      maxFollowUps: num(fd, "maxFollowUps", 1),
      followUpSubject: str(fd, "followUpSubject"),
      followUpBody: String(fd.get("followUpBody") ?? ""),
    });
    return "Bot settings saved";
  });
}

export async function saveKeys(_p: ActionResult, fd: FormData) {
  return guarded(async () => {
    await saveSection("keys", {
      anthropicKey: str(fd, "anthropicKey"),
      aiModel: str(fd, "aiModel") || "claude-opus-5-5",
      jsearchKey: str(fd, "jsearchKey"),
      adzunaAppId: str(fd, "adzunaAppId"),
      adzunaAppKey: str(fd, "adzunaAppKey"),
      hunterKey: str(fd, "hunterKey"),
    });
    return "API keys saved";
  });
}

export async function saveNotify(_p: ActionResult, fd: FormData) {
  return guarded(async () => {
    await saveSection("notify", {
      telegramBotToken: str(fd, "telegramBotToken"),
      telegramChatId: str(fd, "telegramChatId"),
      dailySummary: bool(fd, "dailySummary"),
      summaryHour: num(fd, "summaryHour", 20),
      alertOnReply: bool(fd, "alertOnReply"),
    });
    return "Notification settings saved";
  });
}

export async function clearSecretAction(section: SectionName, field: string) {
  return guarded(async () => {
    await clearSecret(section, field);
    return `${field} removed`;
  });
}

export async function toggleBot() {
  return guarded(async () => {
    const bot = await getSection("bot");
    await saveSection("bot", { enabled: !bot.enabled });
    return bot.enabled ? "Bot OFF" : "Bot ON";
  });
}

/* ---------------- Tests ---------------- */

/** Mail settings from the (possibly unsaved) form, falling back to saved values. Empty password = saved one. */
function mailFromForm(saved: MailConfig, fd: FormData | undefined): MailConfig {
  if (!fd || !fd.has("smtpHost")) return saved;
  return {
    ...saved,
    smtpHost: str(fd, "smtpHost") || saved.smtpHost,
    smtpPort: num(fd, "smtpPort", saved.smtpPort),
    smtpSecure: bool(fd, "smtpSecure"),
    smtpUser: str(fd, "smtpUser") || saved.smtpUser,
    smtpPass: str(fd, "smtpPass").replace(/\s+/g, "") || saved.smtpPass,
    fromName: str(fd, "fromName") || saved.fromName,
    imapHost: str(fd, "imapHost") || saved.imapHost,
    imapPort: num(fd, "imapPort", saved.imapPort),
    imapSecure: bool(fd, "imapSecure"),
    imapPass: str(fd, "imapPass").replace(/\s+/g, "") || saved.imapPass,
  };
}

/** Turn raw SMTP/IMAP errors into something actionable. */
function friendlyMailError(e: unknown): Error {
  const msg = errMsg(e);
  const code = (e as { code?: string; responseCode?: number })?.code ?? "";
  if (code === "EAUTH" || /535|auth|credentials|username and password/i.test(msg)) {
    return new Error(`Login failed. For Gmail, use a 16-character App Password (myaccount.google.com/apppasswords), not your normal password. (${msg})`);
  }
  if (["ECONNECTION", "ETIMEDOUT", "ESOCKET", "ECONNREFUSED", "ENOTFOUND"].includes(code) || /timeout|ENOTFOUND|ECONNREFUSED/i.test(msg)) {
    return new Error(`Can't reach the server. Check host and port (Gmail SMTP: smtp.gmail.com, 465 with SSL on, or 587 with SSL off). (${msg})`);
  }
  if (/wrong version number|ssl|tls/i.test(msg)) {
    return new Error(`SSL mismatch. Use port 465 with SSL ON, or 587 with SSL OFF. (${msg})`);
  }
  return e instanceof Error ? e : new Error(msg);
}

export async function testSmtpAction(fd?: FormData) {
  return guarded(async () => {
    const mail = mailFromForm(await getSection("mail"), fd);
    try {
      await verifySmtp(mail);
    } catch (e) {
      throw friendlyMailError(e);
    }
    return `SMTP connection OK ✔ (${mail.smtpUser} @ ${mail.smtpHost}:${mail.smtpPort})`;
  });
}

export async function testImapAction(fd?: FormData) {
  return guarded(async () => {
    const cfg = await getAll();
    try {
      return `IMAP OK ✔ (${await verifyImap({ ...cfg, mail: mailFromForm(cfg.mail, fd) })})`;
    } catch (e) {
      throw friendlyMailError(e);
    }
  });
}

export async function sendTestMailAction(fd?: FormData) {
  return guarded(async () => {
    const mail = mailFromForm(await getSection("mail"), fd);
    const to = (fd ? str(fd, "testTo") : "") || mail.smtpUser;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new Error("Enter a valid email address to send the test to");
    const withResume = fd ? bool(fd, "testAttachResume") : false;
    const resume = withResume ? await prisma.resume.findFirst({ orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] }) : null;
    try {
      await sendMail(mail, {
        to,
        subject: "Test email from Job Apply Bot",
        body: `Hi,\n\nThis is a test email from Job Apply Bot. If you can read this, the SMTP settings for ${mail.smtpUser} are working.${
          resume ? `\n\nAttached: ${resume.fileName}` : ""
        }\n\nSent at ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST`,
        attachment: resume ? { filename: resume.fileName, content: Buffer.from(resume.data), contentType: resume.mimeType } : null,
      });
    } catch (e) {
      throw friendlyMailError(e);
    }
    return `Test email sent to ${to} ✔ Check the inbox (and the spam folder).`;
  });
}

export async function testAiAction() {
  return guarded(async () => {
    const keys = await getSection("keys");
    const key = anthropicKeyOf(keys);
    if (!key) throw new Error("Anthropic API key is not set");
    return `AI OK ✔ (${keys.aiModel}): ${await testAi(key, keys.aiModel)}`;
  });
}

export async function testTelegramAction() {
  return guarded(async () => {
    const n = await getSection("notify");
    if (!n.telegramBotToken || !n.telegramChatId) throw new Error("Both the bot token and chat id are required");
    await telegram(n, "✅ Job Apply Bot: Telegram connected!");
    return "Telegram message sent ✔";
  });
}

/* ---------------- Bot run ---------------- */

export async function runNowAction(_p: ActionResult, fd: FormData) {
  return guarded(async () => {
    const kind = str(fd, "kind");
    const r = await runCycle({ forceDiscover: kind === "discover", forceInbox: kind === "inbox" });
    if (!r.ran) throw new Error(r.error ?? "The run did not start");
    if (r.error) throw new Error(r.error);
    const parts: string[] = [];
    if (r.discover && "fetched" in r.discover) {
      const d = r.discover;
      parts.push(`Jobs: ${d.fetched} found, ${d.new} new → ${d.matched} to review, ${d.queued} queued, ${d.noEmail} without email, ${d.skipped} skipped`);
      const errs = Object.entries(d.sourceErrors);
      if (errs.length) parts.push(`Source errors: ${errs.map(([s, e]) => `${s}: ${e.slice(0, 80)}`).join(" | ")}`);
    }
    if (r.send) parts.push(r.send.action === "none" ? `Send: ${r.send.reason}` : r.send.error ? `Send failed: ${r.send.error}` : `Sent: ${r.send.to}`);
    if (r.inbox) parts.push("scanned" in r.inbox ? `Inbox: ${r.inbox.scanned} scanned, ${r.inbox.replies} replies` : "error" in r.inbox ? `Inbox error: ${r.inbox.error}` : `Inbox: ${r.inbox.skipped}`);
    return { message: parts.join(" · ") || "Done" };
  });
}

/* ---------------- Jobs ---------------- */

export async function setJobStatus(id: string, status: "QUEUED" | "SKIPPED" | "MATCHED") {
  return guarded(async () => {
    const job = await prisma.job.findUniqueOrThrow({ where: { id } });
    if (status === "QUEUED" && !job.email) throw new Error("Add an email first");
    await prisma.job.update({ where: { id }, data: { status, skipReason: status === "SKIPPED" ? "Manually skipped" : null } });
    return status === "QUEUED" ? "Added to the queue" : status === "SKIPPED" ? "Skipped" : "Moved back to review";
  });
}

export async function approveAllMatched() {
  return guarded(async () => {
    const r = await prisma.job.updateMany({ where: { status: "MATCHED", email: { not: null } }, data: { status: "QUEUED" } });
    return `${r.count} jobs queued`;
  });
}

export async function setJobEmail(_p: ActionResult, fd: FormData) {
  return guarded(async () => {
    const id = str(fd, "id");
    const email = str(fd, "email").toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("That email address is not valid");
    const cfg = await getAll();
    await prisma.job.update({
      where: { id },
      data: { email, emailSource: "manual", hrName: str(fd, "hrName") || undefined, status: cfg.bot.reviewMode ? "MATCHED" : "QUEUED" },
    });
    return "Email saved; job moved to review/queue";
  });
}

export async function sendJobNow(id: string) {
  return guarded(async () => {
    const r = await sendJob(id, await getAll());
    return `Email sent → ${r.to}`;
  });
}

export async function previewJobMail(id: string): Promise<ActionResult> {
  try {
    await requireAuth();
    const job = await prisma.job.findUniqueOrThrow({ where: { id } });
    const m = await composeForJob(job, await getAll());
    return { ok: true, message: "", data: { subject: m.subject, body: m.body, template: m.templateName, resume: m.resume?.name ?? "(no resume)" } };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export async function deleteJob(id: string) {
  return guarded(async () => {
    await prisma.job.delete({ where: { id } });
    return "Job deleted";
  });
}

/* ---------------- Applications ---------------- */

const APP_STATUSES: AppStatus[] = ["SENT", "FAILED", "BOUNCED", "REPLIED", "NEED_INFO", "INTERVIEW", "REJECTED"];

export async function setAppStatus(id: string, status: string) {
  return guarded(async () => {
    if (!APP_STATUSES.includes(status as AppStatus)) throw new Error("Invalid status");
    await prisma.application.update({
      where: { id },
      data: { status: status as AppStatus, ...(["REPLIED", "NEED_INFO", "INTERVIEW", "REJECTED"].includes(status) ? { repliedAt: new Date() } : {}) },
    });
    return "Status updated";
  });
}
