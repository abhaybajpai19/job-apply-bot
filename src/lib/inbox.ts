import "server-only";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import type { AppStatus } from "@/generated/prisma/enums";
import { aiClassifyReply, ruleClassifyReply } from "./ai";
import { anthropicKeyOf, type AllConfig, saveSection } from "./config";
import { prisma } from "./db";
import { isFreeMailDomain } from "./email-finder";
import { domainOf, truncate } from "./util";

export type ReplyEvent = { applicationId: string; company: string; role: string; status: AppStatus; from: string; summary: string };

const BOUNCE_FROM = /mailer-daemon|postmaster|mail delivery (subsystem|system)/i;
const BOUNCE_SUBJECT = /undeliver|delivery status notification|failure notice|returned mail|delivery has failed|could not be delivered|address not found/i;

// "REPLIED" must not overwrite a stronger status
const RANK: Record<AppStatus, number> = { SENT: 0, FAILED: 0, BOUNCED: 1, REPLIED: 2, NEED_INFO: 3, REJECTED: 4, INTERVIEW: 5 };

function imapClient(cfg: AllConfig) {
  const { mail } = cfg;
  const pass = mail.imapPass || mail.smtpPass;
  if (!mail.imapHost || !mail.smtpUser || !pass) throw new Error("IMAP settings incomplete");
  return new ImapFlow({
    host: mail.imapHost,
    port: mail.imapPort,
    secure: mail.imapSecure,
    auth: { user: mail.smtpUser, pass },
    logger: false,
    connectionTimeout: 20_000,
  });
}

export async function verifyImap(cfg: AllConfig): Promise<string> {
  const client = imapClient(cfg);
  await client.connect();
  try {
    const mb = await client.mailboxOpen("INBOX", { readOnly: true });
    return `${mb.exists} mails in INBOX`;
  } finally {
    await client.logout().catch(() => {});
  }
}

export async function checkInbox(cfg: AllConfig): Promise<{ scanned: number; events: ReplyEvent[] }> {
  const client = imapClient(cfg);
  const events: ReplyEvent[] = [];
  let scanned = 0;
  const myAddress = cfg.mail.smtpUser.toLowerCase();

  const apps = await prisma.application.findMany({
    where: { sentAt: { gte: new Date(Date.now() - 120 * 86_400_000) } },
    select: { id: true, messageId: true, toEmail: true, status: true, sentAt: true, job: { select: { company: true, title: true } } },
    orderBy: { sentAt: "desc" },
  });
  const byMessageId = new Map(apps.filter((a) => a.messageId).map((a) => [a.messageId!.toLowerCase(), a]));
  const byDomain = new Map<string, (typeof apps)[number]>();
  for (const a of apps) {
    const d = domainOf(a.toEmail);
    if (d && !isFreeMailDomain(a.toEmail) && !byDomain.has(d)) byDomain.set(d, a);
  }
  const byEmail = new Map(apps.map((a) => [a.toEmail.toLowerCase(), a]));

  await client.connect();
  const lock = await client.getMailboxLock("INBOX", { readOnly: true });
  try {
    const mailbox = client.mailbox;
    if (!mailbox) throw new Error("Could not open INBOX");
    const uidValidity = String(mailbox.uidValidity);
    const sameBox = cfg.state.inboxUidValidity === uidValidity && cfg.state.inboxLastUid > 0;

    const found = sameBox
      ? await client.search({ uid: `${cfg.state.inboxLastUid + 1}:*` }, { uid: true })
      : await client.search({ since: new Date(Date.now() - 14 * 86_400_000) }, { uid: true });
    const uids = (found || []).filter((u) => u > (sameBox ? cfg.state.inboxLastUid : 0)).sort((a, b) => a - b).slice(-300);

    let maxUid = sameBox ? cfg.state.inboxLastUid : 0;
    const candidates: { uid: number; app: (typeof apps)[number]; bounce: boolean; from: string; subject: string }[] = [];

    if (uids.length > 0) {
      for await (const msg of client.fetch(uids, { uid: true, envelope: true, headers: ["in-reply-to", "references"] }, { uid: true })) {
        scanned++;
        maxUid = Math.max(maxUid, msg.uid);
        const from = msg.envelope?.from?.[0]?.address?.toLowerCase() ?? "";
        const fromName = msg.envelope?.from?.[0]?.name ?? "";
        const subject = msg.envelope?.subject ?? "";
        if (!from || from === myAddress) continue;

        const headers = msg.headers?.toString("utf8").toLowerCase() ?? "";
        const ids = headers.match(/<[^>]+>/g) ?? [];
        let app = ids.map((id) => byMessageId.get(id)).find(Boolean);

        const bounce = BOUNCE_FROM.test(`${from} ${fromName}`) || BOUNCE_SUBJECT.test(subject);
        if (!app && !bounce) {
          app = byEmail.get(from);
          if (!app && !isFreeMailDomain(from)) {
            const d = domainOf(from);
            if (d) app = byDomain.get(d) ?? byDomain.get(d.split(".").slice(-2).join("."));
          }
        }
        if (app || bounce) candidates.push({ uid: msg.uid, app: app!, bounce, from, subject });
      }
    }

    const apiKey = anthropicKeyOf(cfg.keys);
    for (const c of candidates) {
      const full = await client.fetchOne(String(c.uid), { source: true }, { uid: true });
      if (!full || !full.source) continue;
      const parsed = await simpleParser(full.source);
      const text = (parsed.text ?? "").trim();

      let app = c.app;
      if (c.bounce) {
        // Find the original recipient in the bounce message
        const lower = text.toLowerCase();
        app = app ?? apps.find((a) => lower.includes(a.toEmail.toLowerCase()))!;
        if (!app) continue;
        await prisma.application.update({ where: { id: app.id }, data: { status: "BOUNCED", error: truncate(text.split("\n").slice(0, 6).join(" "), 300) } });
        events.push({ applicationId: app.id, company: app.job.company, role: app.job.title, status: "BOUNCED", from: c.from, summary: "Email bounced (the address may be wrong)" });
        continue;
      }
      if (!app || (parsed.date && parsed.date < app.sentAt)) continue;

      // Drop the quoted original and classify only the new reply
      const replyOnly = text.split(/\n(?:On .+wrote:|-{2,}\s*Original Message|From: .+\n)/i)[0].trim();
      let status: AppStatus = ruleClassifyReply(c.subject, replyOnly);
      let summary = truncate(replyOnly.replace(/\s+/g, " "), 160);
      if (apiKey) {
        try {
          const ai = await aiClassifyReply({ apiKey, model: cfg.keys.aiModel, subject: c.subject, text: replyOnly });
          if (ai) {
            status = ai.category;
            summary = ai.summary;
          }
        } catch {
          /* keep the rule-based result */
        }
      }
      const finalStatus = RANK[status] >= RANK[app.status] || status === "REJECTED" ? status : app.status;
      await prisma.application.update({
        where: { id: app.id },
        data: {
          status: finalStatus,
          repliedAt: parsed.date ?? new Date(),
          replyFrom: c.from,
          replySubject: c.subject,
          replySnippet: truncate(replyOnly, 1500),
        },
      });
      events.push({ applicationId: app.id, company: app.job.company, role: app.job.title, status: finalStatus, from: c.from, summary });
    }

    await saveSection("state", { inboxUidValidity: uidValidity, inboxLastUid: maxUid, lastInboxAt: new Date().toISOString() });
  } finally {
    lock.release();
    await client.logout().catch(() => {});
  }
  return { scanned, events };
}
