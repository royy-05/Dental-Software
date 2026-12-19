import nodemailer from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";

/**
 * Email delivery adapter over SMTP (nodemailer).
 * When SMTP_HOST is empty, prints the full message (including links) to the console.
 */
export interface EmailAttachment {
  filename: string;
  content: string;
  contentType?: string;
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: EmailAttachment[];
  /** Correlation id (delivery log row id) */
  id?: string;
}

export interface SendResult {
  providerMessageId: string;
}

export interface EmailAdapter {
  name: string;
  send(msg: EmailMessage): Promise<SendResult>;
}

export const memoryOutbox: EmailMessage[] = [];

class MemoryEmail implements EmailAdapter {
  name = "memory";
  async send(msg: EmailMessage): Promise<SendResult> {
    memoryOutbox.push(msg);
    return { providerMessageId: `mem_${memoryOutbox.length}` };
  }
}

class ConsoleEmail implements EmailAdapter {
  name = "console";
  constructor(private from: string) {}
  async send(msg: EmailMessage): Promise<SendResult> {
    const providerMessageId = `console_${Date.now().toString(36)}`;
    const attachLine = msg.attachments?.length
      ? `Attachments: ${msg.attachments.map((a) => `${a.filename} (${a.contentType ?? "application/octet-stream"})`).join(", ")}`
      : null;
    console.log(
      [
        "---------------- CONSOLE EMAIL ----------------",
        `ID:      ${providerMessageId}${msg.id ? ` (ref ${msg.id})` : ""}`,
        `From:    ${this.from}`,
        `To:      ${msg.to}`,
        `Subject: ${msg.subject}`,
        ...(attachLine ? [attachLine] : []),
        "-----------------------------------------------",
        msg.text,
        "-----------------------------------------------",
      ].join("\n"),
    );
    return { providerMessageId };
  }
}

export function isBlockedDemoRecipient(raw: string): boolean {
  const match = raw.match(/<([^>]+)>/);
  const email = (match ? match[1] : raw).trim().toLowerCase();
  const at = email.lastIndexOf("@");
  if (at < 0) return false;
  const domain = email.slice(at + 1);
  return (
    domain.endsWith(".test") ||
    domain.endsWith(".invalid") ||
    domain === "example.com" ||
    domain.endsWith(".example.com")
  );
}

class SmtpEmail implements EmailAdapter {
  name = "smtp";
  private transporter: nodemailer.Transporter<SMTPTransport.SentMessageInfo>;
  constructor(
    private from: string,
    opts: { host: string; port: number; secure: boolean; user?: string; pass?: string },
  ) {
    this.transporter = nodemailer.createTransport({
      host: opts.host,
      port: opts.port,
      secure: opts.secure,
      ...(opts.user ? { auth: { user: opts.user, pass: opts.pass ?? "" } } : {}),
    });
  }

  async send(msg: EmailMessage): Promise<SendResult> {
    if (isBlockedDemoRecipient(msg.to)) {
      return { providerMessageId: "skipped_demo_address" };
    }
    const info = await this.transporter.sendMail({
      from: this.from,
      to: msg.to,
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
      attachments: msg.attachments?.map((a) => ({
        filename: a.filename,
        content: a.content,
        contentType: a.contentType,
      })),
      headers: msg.id ? { "X-Kivi-Ref": msg.id } : undefined,
    });
    return { providerMessageId: info.messageId || `smtp_${Date.now().toString(36)}` };
  }
}

export function smtpStatus() {
  const host = (process.env.SMTP_HOST ?? "").trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === "true";
  const from = process.env.EMAIL_FROM ?? "Kivi Health <no-reply@kivihealth.example.com>";
  return {
    configured: host.length > 0,
    driver: host.length > 0 ? ("smtp" as const) : ("console" as const),
    host: host || undefined,
    port,
    secure,
    from,
    userSet: Boolean((process.env.SMTP_USER ?? "").trim()),
  };
}

let adapter: EmailAdapter | null = null;

export function emailAdapter(): EmailAdapter {
  if (adapter) return adapter;
  if (process.env.EMAIL_DRIVER === "memory") {
    adapter = new MemoryEmail();
    return adapter;
  }
  const st = smtpStatus();
  if (st.configured && st.host) {
    adapter = new SmtpEmail(st.from, {
      host: st.host,
      port: st.port,
      secure: st.secure,
      user: (process.env.SMTP_USER ?? "").trim() || undefined,
      pass: process.env.SMTP_PASS ?? "",
    });
  } else {
    adapter = new ConsoleEmail(st.from);
  }
  return adapter;
}

export function resetEmailAdapter() {
  adapter = null;
}

export function setEmailAdapter(a: EmailAdapter | null) {
  adapter = a;
}

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
