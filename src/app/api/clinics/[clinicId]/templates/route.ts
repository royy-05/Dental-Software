import { handler } from "@/server/http";
import { withPlatform, withTenant } from "@/server/db";
import { effectiveTemplates } from "@/server/services/notify";
import { toTemplate } from "@/server/mappers";

const DEFAULT_CLINIC_TEMPLATES: { event: string; subject: string; body: string }[] = [
  {
    event: "booked_new",
    subject: "Appointment confirmed at {{clinic_name}}",
    body: "Hi {{patient_name}},\n\nYour appointment with {{provider}} at {{location}} is confirmed for {{date}} at {{time}}.\n\nManage or reschedule: {{manage_link}}\n\nThank you,\n{{clinic_name}}",
  },
  {
    event: "booking_request",
    subject: "Appointment request received at {{clinic_name}}",
    body: "Hi {{patient_name}},\n\nWe received your appointment request with {{provider}} at {{location}} for {{date}} at {{time}}. Our team will confirm shortly.\n\nManage request: {{manage_link}}\n\nThank you,\n{{clinic_name}}",
  },
  {
    event: "rescheduled",
    subject: "Appointment rescheduled at {{clinic_name}}",
    body: "Hi {{patient_name}},\n\nYour appointment with {{provider}} at {{location}} has been moved to {{date}} at {{time}}.\n\nManage or cancel: {{manage_link}}\n\nThank you,\n{{clinic_name}}",
  },
  {
    event: "cancelled",
    subject: "Appointment cancelled at {{clinic_name}}",
    body: "Hi {{patient_name}},\n\nYour appointment at {{clinic_name}} ({{location}}) scheduled for {{date}} at {{time}} has been cancelled.\n\nThank you,\n{{clinic_name}}",
  },
  {
    event: "reminder_24h",
    subject: "Reminder: appointment tomorrow at {{clinic_name}}",
    body: "Hi {{patient_name}},\n\nThis is a reminder for your appointment with {{provider}} at {{location}} on {{date}} at {{time}}.\n\nManage or reschedule: {{manage_link}}\n\nSee you soon,\n{{clinic_name}}",
  },
];

const CORE_EVENTS = new Set(DEFAULT_CLINIC_TEMPLATES.map((t) => t.event));

export const GET = handler(
  { summary: "Email templates for clinic booking events (clinic overrides or platform defaults)", access: { kind: "clinic", permission: "templates:manage" } },
  async ({ clinicId }) => {
    const existing = await withTenant(clinicId, (tx) => effectiveTemplates(tx, clinicId));
    const missing = DEFAULT_CLINIC_TEMPLATES.filter((d) => !existing.some((e) => e.event === d.event));
    if (missing.length > 0) {
      await withPlatform(async (ptx) => {
        for (const d of missing) {
          const found = await ptx.messageTemplate.findFirst({ where: { clinicId: null, event: d.event, channel: "email" } });
          if (!found) {
            await ptx.messageTemplate.create({
              data: { clinicId: null, event: d.event, channel: "email", subject: d.subject, body: d.body, enabled: true },
            });
          }
        }
      });
      const reloaded = await withTenant(clinicId, (tx) => effectiveTemplates(tx, clinicId));
      return reloaded.filter((t) => CORE_EVENTS.has(t.event));
    }
    return existing.filter((t) => CORE_EVENTS.has(t.event)).map((t) => t) ?? existing.map((t) => toTemplate(t as never));
  },
);
