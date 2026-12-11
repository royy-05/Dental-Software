import { format } from "date-fns";
import type {
  Appointment,
  Channel,
  Clinic,
  DeliveryStatus,
  MessageLog,
  MessageTemplate,
  OptOut,
  Provider,
  Reason,
  TemplateEvent,
} from "@/types";
import { fromWall, nowInZone } from "./time";

export const BOOKING_BASE_URL = "https://book.kivihealth.example.com";

export type NotifyEvent = "booked" | "confirmed" | "cancelled" | "rescheduled" | "declined" | "confirmation_request" | "resend" | "reminders";

export interface NotifyContext {
  clinic: Clinic;
  appointment: Appointment;
  reason?: Reason;
  provider?: Provider;
  templates: MessageTemplate[];
  optOuts: OptOut[];
  now: Date;
  quietHours?: { start: number; end: number };
  baseUrl?: string;
}

export function renderTemplate(body: string, vars: Record<string, string>): string {
  return body.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, key: string) => (key in vars ? vars[key] : m));
}

export function manageLink(clinic: Clinic, appt: Appointment, baseUrl = BOOKING_BASE_URL): string {
  return `${baseUrl}/book/${clinic.slug}/manage/${appt.token}`;
}

export function templateVars(
  clinic: Clinic,
  appt: Appointment,
  reason: Reason | undefined,
  provider: Provider | undefined,
  baseUrl = BOOKING_BASE_URL,
  locationName?: string,
): Record<string, string> {
  const start = fromWall(appt.start);
  const patientName = `${appt.patient.firstName} ${appt.patient.lastName}`.trim();
  const dateStr = format(start, "EEE, MMM d, yyyy");
  const timeStr = format(start, "h:mm a");
  const provName = provider?.displayName ?? "our team";
  const link = manageLink(clinic, appt, baseUrl);
  const loc = locationName || clinic.name;
  return {
    patient_name: patientName,
    practice_name: clinic.name,
    rfv_name: reason?.name ?? "appointment",
    apt_date: dateStr,
    start_time: timeStr,
    provider_name: provName,
    reschedule_link: link,
    date: dateStr,
    time: timeStr,
    provider: provName,
    location: loc,
    manage_link: link,
  };
}

export function simulateDelivery(id: string, _channel: Channel, to: string): { status: DeliveryStatus; error?: string } {
  if (/invalid|bounce/i.test(to)) return { status: "bounced", error: "Mailbox does not exist" };
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  const r = (h % 1000) / 1000;
  if (r < 0.01) return { status: "failed", error: "Provider timeout" };
  return { status: "delivered" };
}

let seq = 0;
function msgId() {
  seq += 1;
  return `msg_${Date.now().toString(36)}_${seq.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function findTemplate(templates: MessageTemplate[], event: TemplateEvent) {
  return templates.find((t) => t.event === event && t.channel === "email");
}

export interface Draft {
  channel: "email";
  recipientType: "patient" | "clinic";
  to: string;
  event: MessageLog["event"];
  subject?: string;
  body: string;
  scheduledFor?: Date;
}

export type Disposition =
  | { kind: "blocked"; error: string }
  | { kind: "deferred"; scheduledFor: Date; note?: string }
  | { kind: "send" };

export function dispositionFor(d: Draft, ctx: Pick<NotifyContext, "clinic" | "optOuts" | "now">): Disposition {
  const localNow = nowInZone(ctx.clinic.timeZone, ctx.now);
  if (
    d.recipientType === "patient" &&
    ctx.optOuts.some((o) => o.clinicId === ctx.clinic.id && o.phone === d.to && (o.kind === "email_bounce" || o.kind === "email_unsubscribe"))
  ) {
    return { kind: "blocked", error: "Address bounced or unsubscribed" };
  }
  if (d.scheduledFor && d.scheduledFor > localNow) {
    return { kind: "deferred", scheduledFor: d.scheduledFor };
  }
  return { kind: "send" };
}

export function finalizeMessages(drafts: Draft[], ctx: NotifyContext): MessageLog[] {
  return drafts.map((d) => {
    const id = msgId();
    const base: MessageLog = {
      id,
      clinicId: ctx.clinic.id,
      appointmentId: ctx.appointment.id,
      channel: "email",
      direction: "outbound",
      recipientType: d.recipientType,
      to: d.to,
      event: d.event,
      subject: d.subject,
      body: d.body,
      status: "sent",
      createdAt: ctx.now.toISOString(),
    };
    const disp = dispositionFor(d, ctx);
    if (disp.kind === "blocked") return { ...base, status: "failed", error: disp.error };
    if (disp.kind === "deferred") return { ...base, status: "scheduled", error: disp.note };
    return { ...base, ...simulateDelivery(id, "email", d.to) };
  });
}

/** Email notification drafts produced by appointment lifecycle events. */
export function draftMessages(event: NotifyEvent, ctx: Omit<NotifyContext, "optOuts" | "quietHours">): Draft[] {
  const { clinic, appointment: appt, reason, provider, templates } = ctx;
  const vars = templateVars(clinic, appt, reason, provider, ctx.baseUrl);
  const drafts: Draft[] = [];

  const toPatient = (tplEvent: TemplateEvent, scheduledFor?: Date) => {
    const t = findTemplate(templates, tplEvent);
    if (!t || !t.enabled || !appt.patient.email) return;
    drafts.push({
      channel: "email",
      recipientType: "patient",
      to: appt.patient.email,
      event: tplEvent,
      subject: renderTemplate(t.subject, vars),
      body: renderTemplate(t.body, vars),
      scheduledFor,
    });
  };

  const toClinic = (kind: "new" | "cancel" | "reschedule") => {
    const n = clinic.settings.notifications;
    const label = kind === "new" ? "New booking" : kind === "cancel" ? "Cancellation" : "Rescheduled";
    const tpl = findTemplate(templates, "practice_notification");
    const subject = kind === "new" && tpl ? renderTemplate(tpl.subject, vars) : `${label}: ${vars.rfv_name} on ${vars.apt_date}`;
    const body = kind === "new" && tpl ? renderTemplate(tpl.body, vars) : `${label}\n\nPatient: ${vars.patient_name}\nReason: ${vars.rfv_name}\nWhen: ${vars.apt_date} at ${vars.start_time}`;
    const evt: MessageLog["event"] = kind === "cancel" ? "cancellation_alert" : "practice_notification";
    if (!tpl || tpl.enabled) {
      for (const to of [n.clinicAlertEmail, ...n.extraAlertEmails].filter(Boolean)) {
        drafts.push({ channel: "email", recipientType: "clinic", to, event: evt, subject, body });
      }
    }
  };

  const n = clinic.settings.notifications;
  switch (event) {
    case "booked":
    case "resend": {
      if (n.notifyPatientAfterBooking || event === "resend") {
        if (appt.status === "pending" || appt.status === "unconfirmed") {
          toPatient("booking_request");
        } else {
          toPatient(appt.patientType === "new" ? "booked_new" : "booked_returning");
        }
      }
      if (event === "booked") {
        toClinic("new");
        if (clinic.settings.confirmation.sendConfirmPrompt && (appt.status === "unconfirmed" || appt.status === "pending")) {
          toPatient("confirmation_request");
        }
        if (n.remindersEnabled) {
          const start = fromWall(appt.start);
          toPatient("reminder_24h", new Date(start.getTime() - n.reminderFirstHours * 3600000));
          toPatient("reminder_2h", new Date(start.getTime() - n.reminderSecondHours * 3600000));
        }
      }
      break;
    }
    case "confirmed":
      toPatient(appt.patientType === "new" ? "booked_new" : "booked_returning");
      break;
    case "confirmation_request":
      toPatient("confirmation_request");
      break;
    case "reminders": {
      if (n.remindersEnabled) {
        const start = fromWall(appt.start);
        toPatient("reminder_24h", new Date(start.getTime() - n.reminderFirstHours * 3600000));
        toPatient("reminder_2h", new Date(start.getTime() - n.reminderSecondHours * 3600000));
      }
      break;
    }
    case "cancelled":
      toPatient("cancelled");
      toClinic("cancel");
      break;
    case "rescheduled":
      toPatient("rescheduled");
      toClinic("reschedule");
      break;
    case "declined":
      toPatient("declined");
      break;
  }

  const localNow = nowInZone(clinic.timeZone, ctx.now);
  return drafts.filter((d) => !(d.event === "reminder_24h" || d.event === "reminder_2h") || (d.scheduledFor && d.scheduledFor > localNow));
}

export function buildMessages(event: NotifyEvent, ctx: NotifyContext): MessageLog[] {
  return finalizeMessages(draftMessages(event, ctx), ctx);
}
