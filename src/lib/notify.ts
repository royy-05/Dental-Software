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

export type NotifyEvent =
  | "booked"
  | "confirmed"
  | "approved"
  | "cancelled"
  | "rescheduled"
  | "declined"
  | "confirmation_request"
  | "resend"
  | "reminders";

export interface NotifyContext {
  clinic: Clinic;
  appointment: Appointment;
  reason?: Reason;
  provider?: Provider;
  locationName?: string;
  extraClinicRecipients?: string[];
  changeSummary?: string;
  byPatient?: boolean;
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
  extra?: { changeSummary?: string; code?: string },
): Record<string, string> {
  const start = fromWall(appt.start);
  const patientName = `${appt.patient.firstName} ${appt.patient.lastName}`.trim();
  const dateStr = format(start, "EEE, MMM d, yyyy");
  const timeStr = format(start, "h:mm a");
  const provName = provider?.displayName ?? "our care team";
  const link = manageLink(clinic, appt, baseUrl);
  const dashboardLink = `${baseUrl.replace(/\/$/, "")}/clinic/${clinic.slug}/appointments?open=${appt.id}`;
  const loc = locationName || clinic.name;
  const reasonLabel = reason?.name ?? "Appointment";
  return {
    patient_name: patientName,
    clinic_name: clinic.name,
    practice_name: clinic.name,
    reason: reasonLabel,
    rfv_name: reasonLabel,
    apt_date: dateStr,
    start_time: timeStr,
    provider_name: provName,
    reschedule_link: link,
    date: dateStr,
    time: timeStr,
    provider: provName,
    location: loc,
    manage_link: link,
    dashboard_link: dashboardLink,
    change_summary: extra?.changeSummary ?? "",
    code: extra?.code ?? "",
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

export const PHASE_C_TEMPLATE_DEFAULTS: Record<
  | "booking_verification_code"
  | "booking_confirmed"
  | "booking_pending"
  | "booking_approved"
  | "booking_rescheduled"
  | "booking_cancelled"
  | "booking_reminder"
  | "clinic_new_booking"
  | "clinic_booking_changed",
  { subject: string; body: string }
> = {
  booking_verification_code: {
    subject: "Your {{clinic_name}} verification code: {{code}}",
    body: "Hi,\n\nEnter this 6-digit verification code to continue your booking at {{clinic_name}}:\n\n{{code}}\n\nThis code expires in 10 minutes. If you did not request this, you can safely ignore this email.",
  },
  booking_confirmed: {
    subject: "Appointment confirmed at {{clinic_name}}",
    body: "Hi {{patient_name}},\n\nYour {{reason}} appointment with {{provider}} at {{location}} is confirmed for {{date}} at {{time}}.\n\nA calendar invite is attached to this email.\n\nNeed to reschedule or cancel? Use your private link:\n{{manage_link}}\n\nThank you,\n{{clinic_name}}",
  },
  booking_pending: {
    subject: "Appointment request received at {{clinic_name}}",
    body: "Hi {{patient_name}},\n\nWe received your {{reason}} request with {{provider}} at {{location}} for {{date}} at {{time}}. Our team will confirm your appointment shortly.\n\nManage or cancel your request:\n{{manage_link}}\n\nThank you,\n{{clinic_name}}",
  },
  booking_approved: {
    subject: "Appointment approved at {{clinic_name}}",
    body: "Hi {{patient_name}},\n\nYour {{reason}} appointment with {{provider}} at {{location}} on {{date}} at {{time}} has been approved and confirmed.\n\nA calendar invite is attached to this email.\n\nReschedule or cancel:\n{{manage_link}}\n\nThank you,\n{{clinic_name}}",
  },
  booking_rescheduled: {
    subject: "Appointment rescheduled at {{clinic_name}}",
    body: "Hi {{patient_name}},\n\nYour {{reason}} appointment with {{provider}} at {{location}} has been moved to {{date}} at {{time}}.\n\nAn updated calendar invite is attached to this email.\n\nManage your appointment:\n{{manage_link}}\n\nThank you,\n{{clinic_name}}",
  },
  booking_cancelled: {
    subject: "Appointment cancelled at {{clinic_name}}",
    body: "Hi {{patient_name}},\n\nYour {{reason}} appointment at {{clinic_name}} ({{location}}) scheduled for {{date}} at {{time}} has been cancelled.\n\nPlease contact {{clinic_name}} if you would like to book another visit.",
  },
  booking_reminder: {
    subject: "Reminder: appointment tomorrow at {{clinic_name}}",
    body: "Hi {{patient_name}},\n\nThis is a reminder for your {{reason}} appointment with {{provider}} at {{location}} on {{date}} at {{time}}.\n\nManage or reschedule:\n{{manage_link}}\n\nSee you soon,\n{{clinic_name}}",
  },
  clinic_new_booking: {
    subject: "New online booking: {{reason}} on {{date}} at {{time}}",
    body: "A new booking has been placed at {{clinic_name}} ({{location}}).\n\nPatient: {{patient_name}}\nReason: {{reason}}\nProvider: {{provider}}\nWhen: {{date}} at {{time}}\n\nOpen in clinic dashboard:\n{{dashboard_link}}",
  },
  clinic_booking_changed: {
    subject: "Patient appointment change ({{change_summary}}): {{date}} at {{time}}",
    body: "A patient updated their appointment at {{clinic_name}} ({{location}}).\n\nAction: {{change_summary}}\nPatient: {{patient_name}}\nReason: {{reason}}\nProvider: {{provider}}\nWhen: {{date}} at {{time}}\n\nOpen in clinic dashboard:\n{{dashboard_link}}",
  },
};

function findTemplate(templates: MessageTemplate[], event: TemplateEvent, fallbackEvent?: TemplateEvent) {
  const primary = templates.find((t) => t.event === event && t.channel === "email");
  if (primary) return primary;
  if (fallbackEvent) {
    const fb = templates.find((t) => t.event === fallbackEvent && t.channel === "email");
    if (fb) return fb;
  }
  const def = PHASE_C_TEMPLATE_DEFAULTS[event as keyof typeof PHASE_C_TEMPLATE_DEFAULTS];
  if (def) {
    return { id: event, clinicId: null, event, channel: "email" as const, subject: def.subject, body: def.body, enabled: true };
  }
  return undefined;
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
  const { clinic, appointment: appt, reason, provider, locationName, extraClinicRecipients, changeSummary, byPatient, templates } = ctx;
  const vars = templateVars(clinic, appt, reason, provider, ctx.baseUrl, locationName, { changeSummary });
  const drafts: Draft[] = [];

  const toPatient = (tplEvent: TemplateEvent, fallback?: TemplateEvent, scheduledFor?: Date) => {
    const t = findTemplate(templates, tplEvent, fallback);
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
    const tplEvent: TemplateEvent = kind === "new" ? "clinic_new_booking" : "clinic_booking_changed";
    const tpl = findTemplate(templates, tplEvent, "practice_notification");
    if (tpl && !tpl.enabled) return;
    const subject = tpl ? renderTemplate(tpl.subject, vars) : `${kind === "new" ? "New booking" : "Booking update"}: ${vars.reason} on ${vars.date}`;
    const body = tpl ? renderTemplate(tpl.body, vars) : `${vars.reason} on ${vars.date} at ${vars.time}`;
    const recipients = [
      ...new Set(
        [
          clinic.email,
          clinic.settings.notifications.clinicAlertEmail,
          ...clinic.settings.notifications.extraAlertEmails,
          ...(extraClinicRecipients ?? []),
        ]
          .map((e) => e?.trim().toLowerCase())
          .filter(Boolean) as string[],
      ),
    ];
    for (const to of recipients) {
      drafts.push({ channel: "email", recipientType: "clinic", to, event: tplEvent, subject, body });
    }
  };

  const n = clinic.settings.notifications;
  switch (event) {
    case "booked":
    case "resend": {
      if (n.notifyPatientAfterBooking || event === "resend") {
        if (appt.status === "pending" || appt.status === "unconfirmed") {
          toPatient("booking_pending", "booking_request");
        } else {
          toPatient("booking_confirmed", "booked_new");
        }
      }
      if (event === "booked") {
        toClinic("new");
        if (n.remindersEnabled && appt.status === "confirmed") {
          const start = fromWall(appt.start);
          toPatient("booking_reminder", "reminder_24h", new Date(start.getTime() - 24 * 3600000));
        }
      }
      break;
    }
    case "approved":
      toPatient("booking_approved", "booking_confirmed");
      if (n.remindersEnabled) {
        const start = fromWall(appt.start);
        toPatient("booking_reminder", "reminder_24h", new Date(start.getTime() - 24 * 3600000));
      }
      break;
    case "confirmed":
      toPatient("booking_confirmed", "booked_new");
      if (event === "confirmed" && appt.bookedBy === "patient") {
        toClinic("new");
      }
      if (n.remindersEnabled) {
        const start = fromWall(appt.start);
        toPatient("booking_reminder", "reminder_24h", new Date(start.getTime() - 24 * 3600000));
      }
      break;
    case "confirmation_request":
      toPatient("confirmation_request");
      break;
    case "reminders": {
      if (n.remindersEnabled) {
        const start = fromWall(appt.start);
        toPatient("booking_reminder", "reminder_24h", new Date(start.getTime() - 24 * 3600000));
      }
      break;
    }
    case "cancelled":
      toPatient("booking_cancelled", "cancelled");
      if (byPatient) toClinic("cancel");
      break;
    case "rescheduled":
      toPatient("booking_rescheduled", "rescheduled");
      if (byPatient) toClinic("reschedule");
      break;
    case "declined":
      toPatient("declined", "booking_cancelled");
      break;
  }

  const localNow = nowInZone(clinic.timeZone, ctx.now);
  return drafts.filter((d) => !(d.event === "booking_reminder" || d.event === "reminder_24h" || d.event === "reminder_2h") || (d.scheduledFor && d.scheduledFor > localNow));
}

export function buildMessages(event: NotifyEvent, ctx: NotifyContext): MessageLog[] {
  return finalizeMessages(draftMessages(event, ctx), ctx);
}
