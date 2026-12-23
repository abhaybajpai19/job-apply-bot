import "server-only";
import nodemailer from "nodemailer";
import type { MailConfig } from "./config";
import { escapeHtml } from "./util";

function transport(mail: MailConfig) {
  if (!mail.smtpHost || !mail.smtpUser || !mail.smtpPass) {
    throw new Error("SMTP settings are incomplete (host, user, password). Fill them in under Settings → Mail");
  }
  return nodemailer.createTransport({
    host: mail.smtpHost,
    port: mail.smtpPort,
    secure: mail.smtpSecure,
    auth: { user: mail.smtpUser, pass: mail.smtpPass },
    connectionTimeout: 20_000,
    greetingTimeout: 20_000,
    socketTimeout: 60_000,
  });
}

/** Turn the plain-text body into simple HTML (clickable links, same line breaks). */
function toHtml(text: string): string {
  const linked = escapeHtml(text).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>');
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#222">${linked
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px">${p.replace(/\n/g, "<br>")}</p>`)
    .join("")}</div>`;
}

export type OutgoingMail = {
  to: string;
  subject: string;
  body: string;
  attachment?: { filename: string; content: Buffer; contentType: string } | null;
  inReplyTo?: string | null;
  references?: string | null;
};

export async function sendMail(mail: MailConfig, msg: OutgoingMail): Promise<{ messageId: string }> {
  const t = transport(mail);
  const info = await t.sendMail({
    from: { name: mail.fromName || mail.smtpUser, address: mail.smtpUser },
    to: msg.to,
    cc: mail.cc || undefined,
    bcc: mail.bccSelf ? mail.smtpUser : undefined,
    subject: msg.subject,
    text: msg.body,
    html: toHtml(msg.body),
    attachments: msg.attachment ? [msg.attachment] : [],
    inReplyTo: msg.inReplyTo ?? undefined,
    references: msg.references ?? undefined,
  });
  return { messageId: info.messageId };
}

export async function verifySmtp(mail: MailConfig): Promise<void> {
  await transport(mail).verify();
}
