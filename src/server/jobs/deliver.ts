import { format } from "date-fns";
import type { Clinic } from "@/types";
import { fromWall, nowInZone, toWall } from "@/lib/time";
import { zonedWallToUtc } from "@/lib/tz";
import { generateAppointmentIcs } from "@/lib/ics";
import { prisma, withPlatform, withTenant, type Tx } from "../db";
import { emailAdapter, escapeHtml, isBlockedDemoRecipient, type EmailAttachment } from "../messaging/email";
import { log } from "../log";
import { dbToWall } from "../mappers";
import { loadClinic } from "../services/clinic";
import { purgeExpiredHolds } from "../services/booking";
import { purgeDeletedClinics, purgeExpiredPatientData } from "./retention";

const STALE_EVENTS = new Set(["booking_reminder", "reminder_24h", "reminder_2h", "confirmation_request"]);
const ICS_EVENTS = new Set(["booking_confirmed", "booking_approved", "booking_rescheduled", "booked_new", "booked_returning", "rescheduled"]);

export type DeliveryOutcome = "sent" | "delivered" | "failed" | "skipped" | "not_due" | "already_handled";

/** Deliver a platform EmailLog row (SMTP or console fallback). */
export async function deliverEmailLog(emailLogId: string, now = new Date()): Promise<"sent" | "failed" | "skipped" | "already_handled"> {
  const claimed = await withPlatform(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      UPDATE email_logs SET status = 'sending', attempts = attempts + 1
      WHERE id = ${emailLogId} AND status IN ('queued', 'failed')
      RETURNING id`;
    return rows.length > 0;
  });
  if (!claimed) return "already_handled";

  const row = await withPlatform((tx) => tx.emailLog.findUniqueOrThrow({ where: { id: emailLogId } }));
  if (isBlockedDemoRecipient(row.to)) {
    await withPlatform((tx) =>
      tx.emailLog.update({
        where: { id: emailLogId },
        data: { status: "skipped", error: "skipped: demo address" },
      }),
    );
    return "skipped";
  }
  try {
    const adapter = emailAdapter();
    const res = await adapter.send({
      to: row.to,
      subject: row.subject,
      text: row.textBody,
      html: row.htmlBody || textToHtml(row.textBody),
      id: row.id,
    });
    await withPlatform((tx) =>
      tx.emailLog.update({
        where: { id: emailLogId },
        data: { status: "sent", sentAt: now, provider: adapter.name, providerMessageId: res.providerMessageId, error: null },
      }),
    );
    return "sent";
  } catch (e) {
    const error = e instanceof Error ? e.message.slice(0, 500) : "Email send failed";
    await withPlatform((tx) => tx.emailLog.update({ where: { id: emailLogId }, data: { status: "failed", error } }));
    log.warn("Platform email delivery failed", { emailLogId, error });
    return "failed";
  }
}

/** Email-only clinic message delivery. */
export async function deliverMessage(messageId: string, now = new Date()): Promise<DeliveryOutcome> {
  const claimed = await withPlatform(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      UPDATE message_logs SET status = 'sending'
      WHERE id = ${messageId} AND status IN ('queued', 'scheduled') AND (scheduled_for IS NULL OR scheduled_for <= ${now})
      RETURNING id`;
    return rows.length > 0;
  });
  if (!claimed) {
    const row = await withPlatform((tx) => tx.messageLog.findUnique({ where: { id: messageId }, select: { status: true, scheduledFor: true } }));
    if (row && (row.status === "queued" || row.status === "scheduled") && row.scheduledFor && row.scheduledFor > now) return "not_due";
    return "already_handled";
  }
  const msg = await withPlatform((tx) =>
    tx.messageLog.findUniqueOrThrow({
      where: { id: messageId },
      include: {
        appointment: {
          select: {
            id: true,
            status: true,
            version: true,
            start: true,
            end: true,
            reasonId: true,
            providerId: true,
            locationId: true,
          },
        },
        clinic: { select: { name: true, phone: true, email: true, timeZone: true } },
      },
    }),
  );
  if (STALE_EVENTS.has(msg.event) && msg.appointment && !["pending", "unconfirmed", "confirmed"].includes(msg.appointment.status)) {
    await withPlatform((tx) => tx.messageLog.update({ where: { id: messageId }, data: { status: "skipped", error: `Appointment is ${msg.appointment!.status}` } }));
    return "skipped";
  }
  if (msg.event === "confirmation_request" && msg.appointment?.status === "confirmed") {
    await withPlatform((tx) => tx.messageLog.update({ where: { id: messageId }, data: { status: "skipped", error: "Already confirmed" } }));
    return "skipped";
  }
  if (msg.channel !== "email") {
    await withPlatform((tx) => tx.messageLog.update({ where: { id: messageId }, data: { status: "skipped", error: "SMS/WhatsApp not enabled in this phase" } }));
    return "skipped";
  }
  if (isBlockedDemoRecipient(msg.to)) {
    await withPlatform((tx) => tx.messageLog.update({ where: { id: messageId }, data: { status: "skipped", error: "skipped: demo address" } }));
    return "skipped";
  }
  try {
    let attachments: EmailAttachment[] | undefined;
    if (msg.recipientType === "patient" && msg.appointment && ICS_EVENTS.has(msg.event)) {
      const appt = msg.appointment;
      const [reasonRow, providerRow, locRow] = await withPlatform((tx) =>
        Promise.all([
          tx.reason.findUnique({ where: { id: appt.reasonId }, select: { name: true } }),
          tx.provider.findUnique({ where: { id: appt.providerId }, select: { displayName: true } }),
          appt.locationId ? tx.location.findUnique({ where: { id: appt.locationId }, select: { name: true, address: true, city: true } }) : Promise.resolve(null),
        ]),
      );
      const startUtc = zonedWallToUtc(dbToWall(appt.start), msg.clinic.timeZone);
      const endUtc = zonedWallToUtc(dbToWall(appt.end), msg.clinic.timeZone);
      const locationText = locRow
        ? [locRow.name, locRow.address, locRow.city].filter(Boolean).join(", ")
        : msg.clinic.name;
      const icsContent = generateAppointmentIcs({
        uid: appt.id,
        startUtc,
        endUtc,
        summary: `${reasonRow?.name ?? "Appointment"} at ${msg.clinic.name}`,
        description: providerRow ? `Provider: ${providerRow.displayName}` : undefined,
        location: locationText,
        organizerName: msg.clinic.name,
        organizerEmail: msg.clinic.email || undefined,
      });
      attachments = [{ filename: "appointment.ics", content: icsContent, contentType: "text/calendar; charset=utf-8; method=REQUEST" }];
    }

    const a = emailAdapter();
    const r = await a.send({
      to: msg.to,
      subject: msg.subject ?? msg.clinic.name,
      text: msg.body,
      html: textToHtml(msg.body),
      attachments,
      id: msg.id,
    });
    await withPlatform(async (tx) => {
      await tx.messageLog.update({ where: { id: messageId }, data: { status: "sent", sentAt: now, provider: a.name, providerMessageId: r.providerMessageId, error: null } });
      if (msg.direction === "outbound") {
        await tx.clinic.update({ where: { id: msg.clinicId }, data: { emailsSent: { increment: 1 } } });
      }
    });
    return "sent";
  } catch (e) {
    const error = e instanceof Error ? e.message.slice(0, 500) : "Send failed";
    await withPlatform((tx) => tx.messageLog.update({ where: { id: messageId }, data: { status: "failed", error } }));
    log.warn("Message delivery failed", { messageId, channel: msg.channel, error });
    return "failed";
  }
}

export function textToHtml(text: string): string {
  return `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5">${escapeHtml(text)
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>')
    .replace(/\n/g, "<br>")}</div>`;
}

export async function sweepDueEmails(now = new Date(), limit = 100): Promise<{ sent: number; failed: number }> {
  await withPlatform((tx) => tx.$executeRaw`UPDATE email_logs SET status = 'queued' WHERE status = 'sending' AND created_at < ${new Date(now.getTime() - 10 * 60_000)}`);
  const due = await withPlatform((tx) =>
    tx.emailLog.findMany({ where: { status: "queued" }, select: { id: true }, orderBy: { createdAt: "asc" }, take: limit }),
  );
  let sent = 0;
  let failed = 0;
  for (const row of due) {
    const r = await deliverEmailLog(row.id, now);
    if (r === "sent") sent++;
    else if (r === "failed") failed++;
  }
  return { sent, failed };
}

export async function sweepDueMessages(now = new Date(), limit = 200): Promise<{ delivered: number; failed: number; skipped: number }> {
  const tally = { delivered: 0, failed: 0, skipped: 0 };
  await withPlatform((tx) => tx.$executeRaw`UPDATE message_logs SET status = 'queued' WHERE status = 'sending' AND created_at < ${new Date(now.getTime() - 10 * 60_000)}`);
  const due = await withPlatform((tx) =>
    tx.messageLog.findMany({
      where: { direction: "outbound", status: { in: ["queued", "scheduled"] }, OR: [{ scheduledFor: null }, { scheduledFor: { lte: now } }] },
      select: { id: true },
      orderBy: { createdAt: "asc" },
      take: limit,
    }),
  );
  for (const m of due) {
    const r = await deliverMessage(m.id, now);
    if (r === "sent" || r === "delivered") tally.delivered++;
    else if (r === "failed") tally.failed++;
    else if (r === "skipped") tally.skipped++;
  }
  return tally;
}

export async function sendDailySummaries(now = new Date()): Promise<number> {
  const clinics = await withPlatform((tx) => tx.clinic.findMany({ where: { deletedAt: null, status: { in: ["active", "trial"] } }, select: { id: true, timeZone: true, settings: true } }));
  let sent = 0;
  for (const c of clinics) {
    const settings = c.settings as unknown as Clinic["settings"];
    if (!settings.notifications.dailySummary || !settings.notifications.clinicAlertEmail) continue;
    const local = nowInZone(c.timeZone, now);
    if (local.getHours() !== 17) continue;
    const dayStart = new Date(now.getTime() - 24 * 3600_000);
    const already = await withTenant(c.id, (tx) => tx.messageLog.count({ where: { event: "daily_summary", createdAt: { gte: dayStart } } }));
    if (already) continue;
    await withTenant(c.id, async (tx) => {
      const clinic = await loadClinic(tx, c.id);
      const tomorrow = toWall(new Date(local.getFullYear(), local.getMonth(), local.getDate() + 1)).slice(0, 10);
      const appts = await tx.appointment.findMany({
        where: { start: { gte: new Date(`${tomorrow}T00:00:00.000Z`), lt: new Date(`${tomorrow}T23:59:59.999Z`) }, status: { in: ["unconfirmed", "confirmed"] } },
        include: { patient: { select: { firstName: true, lastName: true } } },
        orderBy: { start: "asc" },
      });
      const [reasons, providers] = await Promise.all([tx.reason.findMany({ select: { id: true, name: true } }), tx.provider.findMany({ select: { id: true, displayName: true } })]);
      const lines = appts.map((a) => `${format(fromWall(dbToWall(a.start)), "h:mm a")}  ${a.patient.firstName} ${a.patient.lastName} · ${reasons.find((r) => r.id === a.reasonId)?.name ?? ""} · ${providers.find((p) => p.id === a.providerId)?.displayName ?? ""} (${a.status})`);
      const body = `Schedule for ${format(fromWall(`${tomorrow}T00:00`), "EEEE, MMMM d")}\n\n${lines.length ? lines.join("\n") : "No appointments booked."}\n\n${lines.length} appointment${lines.length === 1 ? "" : "s"}.`;
      for (const to of [settings.notifications.clinicAlertEmail, ...settings.notifications.extraAlertEmails].filter(Boolean)) {
        await tx.messageLog.create({ data: { clinicId: c.id, channel: "email", direction: "outbound", recipientType: "clinic", to, event: "daily_summary", subject: `${clinic.name}: tomorrow's schedule (${lines.length})`, body, status: "queued", createdAt: now } });
      }
    });
    sent++;
  }
  return sent;
}

export async function recordJobRun(jobName: string, schedule: string, status: "success" | "failed", result: string) {
  await withPlatform((tx) =>
    tx.jobRun.upsert({
      where: { jobName },
      create: { jobName, schedule, lastRunAt: new Date(), lastStatus: status, lastResult: result.slice(0, 500) },
      update: { schedule, lastRunAt: new Date(), lastStatus: status, lastResult: result.slice(0, 500) },
    }),
  ).catch(() => undefined);
}

export async function hourlyTick(now = new Date()) {
  try {
    const holds = await withPlatform((tx) => purgeExpiredHolds(tx, now));
    const summaries = await sendDailySummaries(now);
    await expireRateLimits(now);
    const retention = await purgeExpiredPatientData(now);
    const deletedClinics = await purgeDeletedClinics(now);
    const platformEmails = await sweepDueEmails(now);
    const swept = await sweepDueMessages(now);
    const summary = { holds, summaries, retention, deletedClinics, platformEmails, swept };
    await recordJobRun("hourly-tick", "5 * * * * UTC", "success", JSON.stringify(summary));
    return summary;
  } catch (e) {
    await recordJobRun("hourly-tick", "5 * * * * UTC", "failed", e instanceof Error ? e.message : String(e));
    throw e;
  }
}

async function expireRateLimits(now: Date) {
  await prisma.rateLimit.deleteMany({ where: { windowStart: { lt: new Date(now.getTime() - 2 * 3600_000) } } });
}

export type { Tx };
