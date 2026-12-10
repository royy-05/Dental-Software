import type { PrismaClient } from "@prisma/client";
import { env } from "@/lib/env";
import { PLATFORM_FLAG_CATALOG } from "@/lib/features";
import { hashPassword } from "./auth/password";
import { withPlatform } from "./db";
import { json } from "./mappers";

export const GLOBAL_EMAIL_TEMPLATES = [
  {
    id: "tpl_global_platform_invite",
    event: "platform_invite",
    name: "Platform User Invite",
    category: "auth",
    subject: "Invitation to join Kivi Health Admin ({{role}})",
    body: "Hello {{name}},\n\n{{inviter_name}} invited you to join the Kivi Health admin team as {{role}}.\n\nAccept invite: {{action_url}}\n\nThis link expires in 7 days.",
  },
  {
    id: "tpl_global_clinic_invite",
    event: "clinic_owner_invite",
    name: "Clinic Owner Invite",
    category: "onboarding",
    subject: "Set up {{clinic_name}} on Kivi Health",
    body: "Hello {{name}},\n\n{{inviter_name}} registered {{clinic_name}} on Kivi Health.\n\nSet your password: {{action_url}}\n\nThis link expires in 7 days.",
  },
  {
    id: "tpl_global_password_reset",
    event: "password_reset",
    name: "Password Reset",
    category: "auth",
    subject: "Reset your Kivi Health password",
    body: "Hello {{name}},\n\nReset your password using this single-use link (valid for 1 hour):\n{{action_url}}",
  },
  {
    id: "tpl_global_password_changed",
    event: "password_changed",
    name: "Password Changed Notice",
    category: "security",
    subject: "Your Kivi Health password was changed",
    body: "Hello {{name}},\n\nYour password was changed at {{changed_at}}. Review active sessions at {{action_url}}.",
  },
  {
    id: "tpl_global_new_login",
    event: "new_device_login",
    name: "New Device Login Notice",
    category: "security",
    subject: "New sign-in detected on your Kivi Health account",
    body: "Hello {{name}},\n\nNew sign-in detected from IP {{ip}} ({{device}}) at {{at}}.\n\nReview sessions: {{action_url}}",
  },
  {
    id: "tpl_global_booking_confirm",
    event: "booked_new",
    name: "Booking Confirmation",
    category: "booking",
    subject: "Appointment confirmed at {{practice_name}}",
    body: "Hello {{patient_name}},\n\nYour {{rfv_name}} is scheduled for {{apt_date}} at {{start_time}} with {{provider_name}}.\n\nManage booking: {{reschedule_link}}",
  },
  {
    id: "tpl_global_reminder",
    event: "reminder_24h",
    name: "Appointment Reminder",
    category: "booking",
    subject: "Reminder: appointment tomorrow at {{practice_name}}",
    body: "Hello {{patient_name}},\n\nReminder of your {{rfv_name}} on {{apt_date}} at {{start_time}}.\n\nManage booking: {{reschedule_link}}",
  },
  {
    id: "tpl_global_cancelled",
    event: "cancelled",
    name: "Appointment Cancelled",
    category: "booking",
    subject: "Appointment cancelled at {{practice_name}}",
    body: "Hello {{patient_name}},\n\nYour appointment on {{apt_date}} at {{start_time}} has been cancelled.",
  },
];

const PLAIN_PLANS = [
  {
    id: "starter",
    name: "Starter",
    description: "Core online scheduling for single-location practices.",
    limits: { locations: 1, providers: 5, users: 5, bookingsPerMonth: 500, modules: ["performance"] },
  },
  {
    id: "growth",
    name: "Growth",
    description: "Multi-provider practices with custom branding and analytics.",
    limits: { locations: 3, providers: 20, users: 15, bookingsPerMonth: 2500, modules: ["performance", "custom_domain"] },
  },
  {
    id: "scale",
    name: "Scale",
    description: "Multi-location clinic groups with centralized administration.",
    limits: { locations: 25, providers: 200, users: 100, bookingsPerMonth: 25000, modules: ["performance", "custom_domain", "rwg"] },
  },
];

export interface SeedOptions {
  client?: PrismaClient;
}

/**
 * Idempotent clean production-grade seed:
 * - Creates the three plain plans (Starter, Growth, Scale; price 0).
 * - Creates default PlatformSetting and PlatformFlags if absent.
 * - Creates default global email templates if absent.
 * - Creates the single initial super_admin user from SUPER_ADMIN_EMAIL / SUPER_ADMIN_NAME / SUPER_ADMIN_PASSWORD,
 *   never overwriting an existing user's password or 2FA state.
 * - Never seeds demo clinics, patients, appointments, or secondary test users.
 */
export async function seedDatabase(opts: SeedOptions = {}) {
  const cfg = env();
  const adminEmail = cfg.SUPER_ADMIN_EMAIL.trim().toLowerCase();
  const adminName = cfg.SUPER_ADMIN_NAME.trim();
  const adminPasswordHash = await hashPassword(cfg.SUPER_ADMIN_PASSWORD);

  let createdAdmin = false;

  await withPlatform(
    async (tx) => {
      for (const p of PLAIN_PLANS) {
        await tx.plan.upsert({
          where: { id: p.id },
          create: {
            id: p.id,
            name: p.name,
            priceMonthly: 0,
            currency: "USD",
            billingPeriod: "monthly",
            description: p.description,
            active: true,
            limits: json(p.limits),
          },
          update: {},
        });
      }

      const existingPlatform = await tx.platformSetting.findUnique({ where: { id: "platform" } });
      if (!existingPlatform) {
        await tx.platformSetting.create({
          data: {
            id: "platform",
            value: json({
              branding: {
                platformName: "Kivi Health",
                primaryColor: "#0D4F4B",
                poweredByText: "Powered by Kivi Health",
                emailSenderDomain: "",
              },
              dataRetentionDays: 2555,
              backups: { enabled: true, lastBackupAt: "", retentionDays: 30 },
              maintenanceMode: false,
              sessionIdleMinutes: 30,
              supportEmail: cfg.PUBLIC_CONTACT_EMAIL,
              defaultTimeZone: "Asia/Dubai",
              messaging: {
                emailProvider: "SMTP",
                emailSenderName: "Kivi Health",
                emailFrom: cfg.EMAIL_FROM,
                smsProvider: "None",
                smsNumberPool: [],
                quietHoursStart: 21,
                quietHoursEnd: 8,
                smsCreditLimitDefault: 0,
              },
              integrations: { ga4MeasurementId: "", googleAdsConversionId: "", metaPixelId: "", gtmContainerId: "" },
            }),
          },
        });
      }

      for (const f of PLATFORM_FLAG_CATALOG) {
        await tx.platformFlag.upsert({
          where: { key: f.key },
          create: { key: f.key, enabled: f.defaultEnabled, updatedByName: "System" },
          update: {},
        });
      }

      for (const t of GLOBAL_EMAIL_TEMPLATES) {
        const existingTpl = await tx.messageTemplate.findFirst({ where: { clinicId: null, event: t.event, channel: "email" } });
        if (!existingTpl) {
          await tx.messageTemplate.create({
            data: {
              id: t.id,
              clinicId: null,
              event: t.event,
              channel: "email",
              name: t.name,
              category: t.category,
              subject: t.subject,
              body: t.body,
              enabled: true,
              archived: false,
            },
          });
        }
      }

      const existingAdmin = await tx.user.findUnique({ where: { email: adminEmail } });
      if (!existingAdmin) {
        await tx.user.create({
          data: {
            email: adminEmail,
            name: adminName,
            passwordHash: adminPasswordHash,
            platformRole: "super_admin",
            twoFactor: false,
            forceTwoFactor: true,
            active: true,
            passwordChangedAt: new Date(),
          },
        });
        createdAdmin = true;
      } else {
        await tx.user.update({
          where: { id: existingAdmin.id },
          data: {
            platformRole: existingAdmin.platformRole ?? "super_admin",
            active: true,
            forceTwoFactor: true,
          },
        });
      }
    },
    { client: opts.client },
  );

  return {
    plans: PLAIN_PLANS.length,
    users: 1,
    createdAdmin,
    clinics: 0,
    appointments: 0,
  };
}
