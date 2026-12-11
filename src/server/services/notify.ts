import type { Appointment, Clinic, MessageTemplate, OptOut, PlatformSettings, Provider, Reason } from "@/types";
import { dispositionFor, draftMessages, type NotifyEvent } from "@/lib/notify";
import { toWall } from "@/lib/time";
import { zonedWallToUtc } from "@/lib/tz";
import { withPlatform, type Tx } from "../db";
import { toOptOut, toTemplate, wallToDb } from "../mappers";
import { manageTokenFor, manageUrl } from "../links";

/** A delivery-log row that still needs a pg-boss job (handed to `enqueueMessages()` after transaction commits). */
export interface QueuedJob {
  messageId: string;
  startAfter?: Date;
}

export async function platformSettings(tx: Tx): Promise<PlatformSettings> {
  const row = await tx.platformSetting.findUnique({ where: { id: "platform" } });
  return row?.value as unknown as PlatformSettings;
}

/** Clinic email templates with platform defaults filling any gap. */
export async function effectiveTemplates(tx: Tx, clinicId: string): Promise<MessageTemplate[]> {
  const rows = await tx.messageTemplate.findMany({ where: { channel: "email", OR: [{ clinicId }, { clinicId: null }] } });
  const out = new Map<string, MessageTemplate>();
  for (const t of rows.map(toTemplate)) {
    const key = `${t.event}:email`;
    if (t.clinicId === clinicId || !out.has(key)) out.set(key, t);
  }
  return [...out.values()];
}

export interface NotifyParams {
  clinic: Clinic;
  appointment: Appointment;
  reason?: Reason;
  provider?: Provider;
  locationName?: string;
  byPatient?: boolean;
  changeSummary?: string;
  now?: Date;
  baseUrl?: string;
}

/**
 * Queue appointment lifecycle email notifications (confirmed, approved, rescheduled, cancelled, pending, reminders, clinic alerts)
 * into message_logs for delivery over nodemailer/pg-boss.
 */
export async function queueNotifications(tx: Tx, event: NotifyEvent, p: NotifyParams): Promise<QueuedJob[]> {
  const now = p.now ?? new Date();
  const [templates, optOutRows, clinicStaffEmails] = await Promise.all([
    effectiveTemplates(tx, p.clinic.id),
    tx.optOut.findMany({ where: { clinicId: p.clinic.id } }),
    withPlatform((ptx) =>
      ptx.membership.findMany({
        where: { clinicId: p.clinic.id, status: "active", role: { in: ["clinic_owner", "clinic_manager"] }, user: { active: true } },
        include: { user: { select: { email: true } } },
      }),
    )
      .then((rows) => rows.map((r) => r.user.email))
      .catch(() => [] as string[]),
  ]);
  const optOuts: OptOut[] = optOutRows.map(toOptOut);
  const baseUrl = (p.baseUrl ?? process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const token = p.appointment.token || manageTokenFor({
    id: p.appointment.id,
    version: p.appointment.version ?? 1,
    startUtc: zonedWallToUtc(p.appointment.start, p.clinic.timeZone),
  });
  const appointment: Appointment = { ...p.appointment, token };
  const ctxBase = {
    clinic: p.clinic,
    appointment,
    reason: p.reason,
    provider: p.provider,
    locationName: p.locationName,
    extraClinicRecipients: clinicStaffEmails,
    byPatient: p.byPatient,
    changeSummary: p.changeSummary,
    templates,
    now,
    baseUrl,
  };
  const drafts = draftMessages(event, ctxBase);
  const jobs: QueuedJob[] = [];

  for (const d of drafts) {
    const disp = dispositionFor(d, { clinic: p.clinic, optOuts, now });
    const scheduledFor = disp.kind === "deferred" ? zonedWallToUtc(toWall(disp.scheduledFor), p.clinic.timeZone) : null;
    const row = await tx.messageLog.create({
      data: {
        clinicId: p.clinic.id,
        appointmentId: appointment.id,
        channel: "email",
        direction: "outbound",
        recipientType: d.recipientType,
        to: d.to,
        event: d.event,
        subject: d.subject ?? null,
        body: d.body,
        status: disp.kind === "blocked" ? "failed" : disp.kind === "deferred" ? "scheduled" : "queued",
        createdAt: now,
        scheduledFor,
        error: disp.kind === "blocked" ? disp.error : disp.kind === "deferred" ? (disp.note ?? null) : null,
      },
    });
    if (disp.kind !== "blocked") jobs.push({ messageId: row.id, startAfter: scheduledFor ?? undefined });
  }

  return jobs;
}

export async function cancelPendingMessages(tx: Tx, appointmentId: string, reason: string) {
  await tx.messageLog.updateMany({
    where: {
      appointmentId,
      status: { in: ["queued", "scheduled"] },
      event: { in: ["booking_reminder", "reminder_24h", "reminder_2h", "confirmation_request"] },
    },
    data: { status: "skipped", error: reason },
  });
}

export { manageUrl, wallToDb };
