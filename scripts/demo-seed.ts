import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { addDays, format, subDays } from "date-fns";
import { createPrismaClient, withPlatform } from "../src/server/db";
import { hashPassword } from "../src/server/auth/password";
import { encrypt, randomToken, sha256 } from "../src/server/auth/crypto";
import { generateTotpSecret, otpauthUrl } from "../src/server/auth/totp";
import { defaultClinicSettings, defaultInsuranceSettings } from "../src/lib/clinic-defaults";
import { PHASE_C_TEMPLATE_DEFAULTS } from "../src/lib/notify";
import { json } from "../src/server/mappers";
import { assertDemoEnvGuards, assertDemoNotMixed } from "../src/server/demo/guards";
import { DemoSchedule } from "../src/server/demo/schedule";
import { formatDemoError, type DemoErrorContext } from "../src/server/demo/errors";
import {
  APPOINTMENT_NOTES,
  buildDemoFlow,
  createRng,
  DEMO_CARRIERS,
  DEMO_CLINICS,
  DEMO_DOMAIN,
  DEMO_GLOBAL_TEMPLATES,
  DEMO_GROUP_ID,
  DEMO_GROUP_NAME,
  DEMO_LIBRARY_REASONS,
  DEMO_PLANS,
  DEMO_PLATFORM_USERS,
  INDIA_FIRST_NAMES,
  INDIA_LAST_NAMES,
  TICKET_TEMPLATES,
  UAE_FIRST_NAMES,
  UAE_LAST_NAMES,
  type DemoClinicSeed,
} from "../src/server/demo/data";
import type { Source, StepKey } from "../src/types";

const BASE_URL = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");

const DEMO_INVOICES_BY_CLINIC: Record<
  string,
  { number: string; amount: number; currency: string; status: string; issuedDaysAgo: number; dueDaysAgo: number; paidDaysAgo: number | null; notes: string }[]
> = {
  demo_clinic_brightsmile: [
    { number: "DEMO-INV-1001", amount: 1299, currency: "AED", status: "paid", issuedDaysAgo: 45, dueDaysAgo: 30, paidDaysAgo: 32, notes: "Monthly Scale subscription" },
    { number: "DEMO-INV-1002", amount: 1299, currency: "AED", status: "open", issuedDaysAgo: 5, dueDaysAgo: -10, paidDaysAgo: null, notes: "Current billing cycle" },
  ],
  demo_clinic_palmfamily: [
    { number: "DEMO-INV-1003", amount: 699, currency: "AED", status: "overdue", issuedDaysAgo: 40, dueDaysAgo: 12, paidDaysAgo: null, notes: "Follow-up reminder queued" },
  ],
  demo_clinic_motionphysio: [
    { number: "DEMO-INV-1004", amount: 699, currency: "AED", status: "overdue", issuedDaysAgo: 36, dueDaysAgo: 8, paidDaysAgo: null, notes: "Awaiting bank transfer" },
  ],
  demo_clinic_clearskin: [
    { number: "DEMO-INV-1005", amount: 14999, currency: "INR", status: "paid", issuedDaysAgo: 28, dueDaysAgo: 13, paidDaysAgo: 15, notes: "Monthly Scale plan (India)" },
  ],
};

function parseHm(hm: string): number {
  const [h, m] = hm.split(":").map(Number);
  return (h ?? 9) * 60 + (m ?? 0);
}

function toHm(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function monthKeyOffset(base: Date, monthsBack: number): string {
  const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() - monthsBack, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function makeUniquePatients(rng: ReturnType<typeof createRng>, clinic: DemoClinicSeed) {
  const firstPool = clinic.region === "uae" ? UAE_FIRST_NAMES : INDIA_FIRST_NAMES;
  const lastPool = clinic.region === "uae" ? UAE_LAST_NAMES : INDIA_LAST_NAMES;
  const used = new Set<string>();
  const out: {
    firstName: string;
    lastName: string;
    dob: string;
    phone: string;
    email: string;
    gender: string;
    notes: string;
    hasInsurance: boolean;
    carrierName?: string;
    memberId?: string;
  }[] = [];

  let i = 0;
  let guard = 0;
  while (out.length < clinic.patientCount && guard < clinic.patientCount * 20) {
    guard++;
    const fn = rng.pick(firstPool);
    const ln = rng.pick(lastPool);
    const key = `${fn.toLowerCase()}:${ln.toLowerCase()}`;
    if (used.has(key) && guard < clinic.patientCount * 10) continue;
    used.add(key);
    i++;

    const birthYear = rng.int(1962, 2006);
    const birthMonth = String(rng.int(1, 12)).padStart(2, "0");
    const birthDay = String(rng.int(1, 28)).padStart(2, "0");
    const phone =
      clinic.region === "uae"
        ? `+971 50 000 ${String(1000 + ((i * 7 + out.length) % 8999)).padStart(4, "0")}`
        : `+91 90000 ${String(10000 + ((i * 13 + out.length) % 89999)).padStart(5, "0")}`;
    const localSlug = `${fn}.${ln}.${i}`.toLowerCase().replace(/[^a-z0-9.]/g, "");
    const hasIns = clinic.carriers.length > 0 && rng.chance(0.65);
    const carrier = hasIns ? rng.pick(clinic.carriers) : undefined;

    out.push({
      firstName: fn,
      lastName: ln,
      dob: `${birthYear}-${birthMonth}-${birthDay}`,
      phone,
      email: `${localSlug}.${clinic.staffPrefix}@${DEMO_DOMAIN}`,
      gender: rng.pick(["Female", "Male", "Prefer not to say"]),
      notes: rng.chance(0.18) ? rng.pick(APPOINTMENT_NOTES) : "",
      hasInsurance: hasIns,
      carrierName: carrier?.name,
      memberId: hasIns ? `DM-${rng.int(100000, 999999)}` : undefined,
    });
  }
  return out;
}

async function main() {
  const errCtx: DemoErrorContext = { step: "guards" };
  const { dbUrl, demoPassword, demoTotpSecret } = assertDemoEnvGuards({ requirePassword: true });
  const client = createPrismaClient(dbUrl);
  const started = Date.now();

  try {
    errCtx.step = "mixed-database check";
    await assertDemoNotMixed(client);

    // Detect any existing (including partially seeded) demo clinics before proceeding
    errCtx.step = "detect existing demo clinics";
    const existingDemoClinics = await client.clinic.findMany({
      where: { isDemo: true },
      select: { id: true, name: true },
    });
    if (existingDemoClinics.length > 0) {
      console.log(`Found ${existingDemoClinics.length} existing demo clinic(s); they will be cleanly refreshed.`);
    }

    const rng = createRng(20261219);
    const now = new Date();
    const generatedTotp = !demoTotpSecret;
    const totpSecret = demoTotpSecret || generateTotpSecret();
    const totpEnc = encrypt(totpSecret);
    const passwordHash = await hashPassword(demoPassword);

    const credentials: { email: string; role: string; clinic: string; url: string }[] = [];
    let greenfieldInviteUrl = "";
    const populatedClinicIds: string[] = [];

    // Phase 1: Platform-level demo setup in its own transaction
    errCtx.clinic = "platform";
    errCtx.step = "platform setup";
    await withPlatform(
      async (tx) => {
        for (const p of DEMO_PLANS) {
          await tx.plan.upsert({
            where: { id: p.id },
            create: {
              id: p.id,
              name: p.name,
              priceMonthly: p.priceMonthly,
              currency: p.currency,
              billingPeriod: "monthly",
              description: p.description,
              active: true,
              limits: json(p.limits),
            },
            update: {
              name: p.name,
              priceMonthly: p.priceMonthly,
              currency: p.currency,
              description: p.description,
              limits: json(p.limits),
            },
          });
        }

        for (const r of DEMO_LIBRARY_REASONS) {
          await tx.libraryReason.upsert({
            where: { id: r.id },
            create: r,
            update: r,
          });
        }

        // Upsert by unique carrier name to avoid insurance_carriers_name_key conflicts
        for (const c of DEMO_CARRIERS) {
          await tx.insuranceCarrier.upsert({
            where: { name: c.name },
            create: c,
            update: { category: c.category, archived: false },
          });
        }

        for (const t of DEMO_GLOBAL_TEMPLATES) {
          await tx.messageTemplate.upsert({
            where: { id: t.id },
            create: {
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
            update: {
              name: t.name,
              category: t.category,
              subject: t.subject,
              body: t.body,
            },
          });
        }

        await tx.clinicGroup.upsert({
          where: { id: DEMO_GROUP_ID },
          create: {
            id: DEMO_GROUP_ID,
            name: DEMO_GROUP_NAME,
            contactEmail: `group@${DEMO_DOMAIN}`,
            contactPhone: "+971 50 000 9000",
          },
          update: {
            name: DEMO_GROUP_NAME,
            contactEmail: `group@${DEMO_DOMAIN}`,
            contactPhone: "+971 50 000 9000",
          },
        });

        for (const u of DEMO_PLATFORM_USERS) {
          await tx.user.upsert({
            where: { email: u.email },
            create: {
              id: u.id,
              name: u.name,
              email: u.email,
              passwordHash,
              platformRole: u.platformRole,
              twoFactor: true,
              forceTwoFactor: true,
              totpSecretEnc: totpEnc,
              active: true,
              isDemo: true,
              passwordChangedAt: now,
              lastLoginAt: subDays(now, rng.int(0, 3)),
            },
            update: {
              name: u.name,
              passwordHash,
              platformRole: u.platformRole,
              twoFactor: true,
              forceTwoFactor: true,
              totpSecretEnc: totpEnc,
              active: true,
              isDemo: true,
            },
          });
          credentials.push({
            email: u.email,
            role: u.platformRole,
            clinic: "Platform",
            url: `${BASE_URL}/admin/login`,
          });
        }
      },
      { client, timeoutMs: 60_000 },
    );

    // Phase 2: One atomic transaction per demo clinic so any failure rolls that clinic back cleanly
    for (const c of DEMO_CLINICS) {
      errCtx.clinic = c.name;
      errCtx.step = "clinic transaction";

      const clinicStats = await withPlatform(
        async (tx) => {
          const clinicEmail = `contact.${c.staffPrefix}@${DEMO_DOMAIN}`;
          const settings = defaultClinicSettings(clinicEmail);
          settings.widget.customSlug = c.customSlug ?? undefined;
          settings.notifications.clinicAlertEmail = clinicEmail;
          settings.reports.recipients = [clinicEmail];
          settings.confirmation.sendConfirmPrompt = false;

          errCtx.step = "upsert clinic";
          await tx.clinic.upsert({
            where: { id: c.id },
            create: {
              id: c.id,
              name: c.name,
              slug: c.slug,
              customSlug: c.customSlug,
              specialty: c.specialty,
              status: "active",
              planId: c.planId,
              groupId: c.groupId,
              country: c.country,
              currency: c.currency,
              timeZone: c.timeZone,
              phone: c.phone,
              email: clinicEmail,
              address: `${c.area}, ${c.city}`,
              website: `https://${c.slug}.${DEMO_DOMAIN}`,
              defaultLanguage: "en",
              description: c.aboutText,
              aboutText: c.aboutText,
              bookingPageEnabled: !c.empty,
              widgetEnabled: !c.empty,
              showPrices: true,
              showBios: true,
              requireInsurance: false,
              cutoffHours: 24,
              allowedOrigins: [BASE_URL],
              branding: json({
                headerColor: c.headerColor,
                primaryColor: c.primaryColor,
                secondaryColor: c.secondaryColor,
                theme: c.theme,
              }),
              hours: json(c.hours),
              settings: json(settings),
              insuranceSettings: json(defaultInsuranceSettings()),
              rwg: json({ enabled: false, websiteUrl: "", feedStatus: "off" }),
              pms: json({ name: "None", connected: false }),
              isDemo: true,
              createdAt: subDays(now, c.empty ? 1 : 95),
              lastLoginAt: c.empty ? null : subDays(now, rng.int(0, 2)),
            },
            update: {
              name: c.name,
              slug: c.slug,
              customSlug: c.customSlug,
              specialty: c.specialty,
              status: "active",
              planId: c.planId,
              groupId: c.groupId,
              country: c.country,
              currency: c.currency,
              timeZone: c.timeZone,
              phone: c.phone,
              email: clinicEmail,
              address: `${c.area}, ${c.city}`,
              aboutText: c.aboutText,
              bookingPageEnabled: !c.empty,
              widgetEnabled: !c.empty,
              branding: json({
                headerColor: c.headerColor,
                primaryColor: c.primaryColor,
                secondaryColor: c.secondaryColor,
                theme: c.theme,
              }),
              hours: json(c.hours),
              settings: json(settings),
              isDemo: true,
            },
          });

          // Clear previous demo rows for this clinic inside the same transaction
          errCtx.step = "cleanup previous demo rows";
          await tx.widgetEvent.deleteMany({ where: { clinicId: c.id } });
          await tx.widgetSession.deleteMany({ where: { clinicId: c.id } });
          await tx.messageLog.deleteMany({ where: { clinicId: c.id } });
          await tx.ticket.deleteMany({ where: { clinicId: c.id } });
          await tx.invoice.deleteMany({ where: { clinicId: c.id } });
          await tx.adSpend.deleteMany({ where: { clinicId: c.id } });
          await tx.appointment.deleteMany({ where: { clinicId: c.id } });
          await tx.patient.deleteMany({ where: { clinicId: c.id } });
          await tx.holiday.deleteMany({ where: { clinicId: c.id } });
          await tx.blockout.deleteMany({ where: { clinicId: c.id } });
          await tx.reason.deleteMany({ where: { clinicId: c.id } });
          await tx.provider.deleteMany({ where: { clinicId: c.id } });
          await tx.operatory.deleteMany({ where: { clinicId: c.id } });
          await tx.location.deleteMany({ where: { clinicId: c.id } });
          await tx.clinicInsurance.deleteMany({ where: { clinicId: c.id } });
          await tx.referrer.deleteMany({ where: { clinicId: c.id } });
          await tx.featureFlag.deleteMany({ where: { clinicId: c.id } });
          await tx.flowVersion.deleteMany({ where: { clinicId: c.id } });
          await tx.clinicFlow.deleteMany({ where: { clinicId: c.id } });
          await tx.messageTemplate.deleteMany({ where: { clinicId: c.id } });
          await tx.invite.deleteMany({ where: { clinicId: c.id } });

          errCtx.step = "create booking flow";
          const flowCfg = buildDemoFlow(c);
          await tx.clinicFlow.create({
            data: { clinicId: c.id, draft: json(flowCfg), publishedVersion: 1 },
          });
          await tx.flowVersion.create({
            data: {
              clinicId: c.id,
              version: 1,
              publishedBy: "Demo Seed",
              note: c.empty ? "Initial clinic setup" : `Published demo flow (${c.conditionNote})`,
              config: json(flowCfg),
            },
          });

          if (c.empty) {
            errCtx.step = "create empty clinic defaults";
            await tx.operatory.create({
              data: { clinicId: c.id, name: "Room 1", active: true, order: 0 },
            });
            const inviteToken = randomToken(32);
            const ownerEmail = `owner.${c.staffPrefix}@${DEMO_DOMAIN}`;
            await tx.invite.create({
              data: {
                kind: "clinic_owner",
                email: ownerEmail,
                name: c.staffNames.owner,
                role: "clinic_owner",
                clinicId: c.id,
                invitedByName: "Demo Platform Admin",
                tokenHash: sha256(inviteToken),
                expiresAt: addDays(now, 7),
              },
            });
            return {
              inviteUrl: `${BASE_URL}/clinic/invite/${inviteToken}`,
              ownerEmail,
              appointments: 0,
              skippedCollisions: 0,
              staff: [] as { email: string; role: string }[],
            };
          }

          // Staff accounts
          errCtx.step = "create staff accounts";
          const staffDefs = [
            { role: "clinic_owner" as const, email: `owner.${c.staffPrefix}@${DEMO_DOMAIN}`, name: c.staffNames.owner },
            { role: "clinic_manager" as const, email: `manager.${c.staffPrefix}@${DEMO_DOMAIN}`, name: c.staffNames.manager },
            { role: "front_desk" as const, email: `desk.${c.staffPrefix}@${DEMO_DOMAIN}`, name: c.staffNames.frontDesk },
          ];
          let ownerUserId = "";
          for (const st of staffDefs) {
            const u = await tx.user.upsert({
              where: { email: st.email },
              create: {
                name: st.name,
                email: st.email,
                passwordHash,
                platformRole: null,
                twoFactor: false,
                forceTwoFactor: false,
                active: true,
                isDemo: true,
                passwordChangedAt: now,
                lastLoginAt: subDays(now, rng.int(0, 4)),
              },
              update: {
                name: st.name,
                passwordHash,
                twoFactor: false,
                forceTwoFactor: false,
                active: true,
                isDemo: true,
              },
            });
            await tx.membership.upsert({
              where: { userId_clinicId: { userId: u.id, clinicId: c.id } },
              create: { clinicId: c.id, userId: u.id, role: st.role, status: "active" },
              update: { role: st.role, status: "active" },
            });
            if (st.role === "clinic_owner") ownerUserId = u.id;
          }
          await tx.clinic.update({ where: { id: c.id }, data: { ownerUserId } });

          // Location & operatories
          errCtx.step = "create location and operatories";
          const location = await tx.location.create({
            data: {
              clinicId: c.id,
              name: `${c.name} - ${c.area}`,
              address: `${c.area}`,
              city: c.city,
              country: c.country,
              phone: c.phone,
              email: clinicEmail,
              timeZone: c.timeZone,
              active: true,
              order: 0,
            },
          });

          const operatoryRows = [];
          for (let oi = 0; oi < c.operatories.length; oi++) {
            operatoryRows.push(
              await tx.operatory.create({
                data: { clinicId: c.id, name: c.operatories[oi]!, active: true, order: oi },
              }),
            );
          }
          const operatoryIds = operatoryRows.map((o) => o.id);

          // Providers
          errCtx.step = "create providers";
          const providerRows: { id: string; displayName: string; busyWeight: number }[] = [];
          for (let pi = 0; pi < c.providers.length; pi++) {
            const pDef = c.providers[pi]!;
            const p = await tx.provider.create({
              data: {
                clinicId: c.id,
                displayName: pDef.displayName,
                title: pDef.title,
                specialty: pDef.specialty,
                role: pDef.role,
                bio: `${pDef.specialty} specialist at ${c.name} in ${c.city}.`,
                languages: pDef.languages,
                showOnline: true,
                active: true,
                color: pDef.color,
                order: pi,
              },
            });
            providerRows.push({ id: p.id, displayName: p.displayName, busyWeight: pDef.busyWeight });

            await tx.providerLocation.create({
              data: { clinicId: c.id, providerId: p.id, locationId: location.id },
            });

            const op = operatoryRows[pi % operatoryRows.length];
            if (op) {
              await tx.providerOperatory.create({
                data: { clinicId: c.id, providerId: p.id, operatoryId: op.id },
              });
            }

            for (let d = 0; d < 7; d++) {
              const dayCfg = c.hours[d as 0];
              if (!dayCfg.enabled) continue;
              await tx.providerHours.create({
                data: {
                  clinicId: c.id,
                  providerId: p.id,
                  locationId: location.id,
                  weekday: d,
                  enabled: true,
                  start: dayCfg.start,
                  end: dayCfg.end,
                },
              });
            }

            await tx.providerBreak.create({
              data: {
                clinicId: c.id,
                providerId: p.id,
                weekday: null,
                start: "13:00",
                end: "14:00",
                label: "Lunch break",
              },
            });

            if (pi % 2 === 0) {
              const offDay = addDays(now, rng.int(8, 22));
              await tx.providerTimeOff.create({
                data: {
                  clinicId: c.id,
                  providerId: p.id,
                  start: offDay,
                  end: offDay,
                  reason: "Planned leave",
                },
              });
            }
          }

          // Visit reasons
          errCtx.step = "create visit reasons";
          const reasonRows: { id: string; name: string; duration: number; patientType: string }[] = [];
          for (let ri = 0; ri < c.reasons.length; ri++) {
            const rDef = c.reasons[ri]!;
            const r = await tx.reason.create({
              data: {
                clinicId: c.id,
                name: rDef.name,
                description: rDef.description,
                duration: rDef.duration,
                patientType: rDef.patientType,
                color: rDef.color,
                price: rDef.price,
                estimatedValue: rDef.price,
                visibility: "online",
                active: true,
                order: ri,
                questions: json(rDef.questions ?? []),
              },
            });
            reasonRows.push({ id: r.id, name: r.name, duration: r.duration, patientType: r.patientType });

            for (const p of providerRows) {
              await tx.reasonProvider.create({ data: { clinicId: c.id, reasonId: r.id, providerId: p.id } });
            }
            const op = operatoryRows[ri % operatoryRows.length];
            if (op) {
              await tx.reasonOperatory.create({ data: { clinicId: c.id, reasonId: r.id, operatoryId: op.id } });
            }
          }

          // Insurances, referrers, holidays, templates, flags
          errCtx.step = "create clinic config";
          for (const car of c.carriers) {
            await tx.clinicInsurance.create({
              data: { clinicId: c.id, name: car.name, status: car.status, custom: false },
            });
          }

          await tx.referrer.createMany({
            data: [
              { clinicId: c.id, publicId: 1, name: "Google Ads Landing", sourceType: "google_ads" },
              { clinicId: c.id, publicId: 2, name: "Google Business Profile", sourceType: "gbp" },
              { clinicId: c.id, publicId: 3, name: "Clinic Website Header", sourceType: "website" },
            ],
          });

          await tx.holiday.createMany({
            data: [
              { clinicId: c.id, date: addDays(now, 18), name: "Staff Training Day" },
              { clinicId: c.id, date: addDays(now, 42), name: "Clinic Maintenance Closure" },
            ],
          });

          for (const [event, tpl] of Object.entries(PHASE_C_TEMPLATE_DEFAULTS)) {
            if (!["booking_confirmed", "booking_pending", "booking_rescheduled", "booking_cancelled", "booking_reminder"].includes(event)) continue;
            await tx.messageTemplate.create({
              data: {
                clinicId: c.id,
                event,
                channel: "email",
                name: event.replace(/_/g, " "),
                category: "booking",
                subject: tpl.subject,
                body: `${tpl.body}\n\nWarm regards from the ${c.name} team (${c.templateTone}).`,
                enabled: true,
              },
            });
          }

          if (c.id === "demo_clinic_brightsmile") {
            await tx.featureFlag.create({
              data: { clinicId: c.id, key: "custom_domain", enabled: true, updatedByName: "Demo Seed" },
            });
          }
          if (c.id === "demo_clinic_clearskin") {
            await tx.featureFlag.create({
              data: { clinicId: c.id, key: "rwg", enabled: true, updatedByName: "Demo Seed" },
            });
          }

          // Patients
          errCtx.step = "create patients";
          const patientDefs = makeUniquePatients(rng, c);
          const patientIds: { id: string; email: string; hasInsurance: boolean; carrierName?: string; memberId?: string }[] = [];
          for (const pDef of patientDefs) {
            const pRow = await tx.patient.create({
              data: {
                clinicId: c.id,
                firstName: pDef.firstName,
                lastName: pDef.lastName,
                dob: pDef.dob,
                phone: pDef.phone,
                email: pDef.email,
                gender: pDef.gender,
                notes: pDef.notes,
                insurance: pDef.hasInsurance
                  ? json({ carrier: pDef.carrierName, memberId: pDef.memberId, selfPay: false })
                  : json({ carrier: "", memberId: "", selfPay: true }),
                consentGiven: true,
                consentAt: subDays(now, rng.int(10, 90)),
                createdAt: subDays(now, rng.int(10, 90)),
              },
            });
            patientIds.push({
              id: pRow.id,
              email: pDef.email,
              hasInsurance: pDef.hasInsurance,
              carrierName: pDef.carrierName,
              memberId: pDef.memberId,
            });
          }

          // Appointments: collision-free across provider, operatory, and patient using [start, end)
          errCtx.step = "create appointments";
          const schedule = new DemoSchedule();

          // Load any pre-existing appointments for this clinic into the occupied schedule
          const preexisting = await tx.appointment.findMany({
            where: { clinicId: c.id, status: { notIn: ["cancelled", "declined"] } },
            select: { providerId: true, operatoryId: true, patientId: true, start: true, end: true },
          });
          for (const ex of preexisting) {
            if (ex.end.getTime() > ex.start.getTime()) {
              schedule.reserve({
                providerId: ex.providerId,
                operatoryId: ex.operatoryId,
                patientId: ex.patientId,
                startMs: ex.start.getTime(),
                endMs: ex.end.getTime(),
              });
            }
          }

          const msgLogSample: { apptId: string; to: string; event: string; status: string; at: Date; error?: string }[] = [];
          let totalAppointments = 0;
          let skippedCollisions = 0;

          for (let offset = -60; offset <= 30; offset++) {
            const day = addDays(now, offset);
            const weekday = day.getDay();
            const dayHours = c.hours[weekday as 0];
            if (!dayHours.enabled) continue;

            const dayKey = format(day, "yyyy-MM-dd");
            let target = rng.int(c.dailyMin, c.dailyMax);
            if (weekday === 2 || weekday === 3) target = Math.min(c.dailyMax + 2, target + 2);
            if (c.shortFriday && weekday === 5) target = Math.max(4, Math.floor(target * 0.45));
            if (offset === 0) target = Math.max(target, c.dailyMin + 2);

            const openMin = parseHm(dayHours.start);
            const closeMin = parseHm(dayHours.end);

            let createdToday = 0;
            for (let attempt = 0; attempt < target * 4 && createdToday < target; attempt++) {
              const totalW = providerRows.reduce((s, p) => s + p.busyWeight, 0);
              let pickW = rng.next() * totalW;
              let provider = providerRows[0]!;
              for (const pr of providerRows) {
                pickW -= pr.busyWeight;
                if (pickW <= 0) {
                  provider = pr;
                  break;
                }
              }

              const reason = rng.pick(reasonRows);
              const maxStartMin = closeMin - reason.duration;
              if (maxStartMin <= openMin) continue;

              const slotChoices: number[] = [];
              for (let m = openMin; m <= maxStartMin; m += 15) {
                if (m >= 13 * 60 && m < 14 * 60) continue;
                slotChoices.push(m);
              }
              if (!slotChoices.length) continue;

              const patient = rng.pick(patientIds);
              const startIdx = rng.int(0, slotChoices.length - 1);

              // Probe from a random slot forward until finding one where provider, patient, and an operatory are all free
              let chosenStart: Date | null = null;
              let chosenEnd: Date | null = null;
              let chosenOperatoryId: string | null = null;

              for (let step = 0; step < slotChoices.length; step++) {
                const startMin = slotChoices[(startIdx + step) % slotChoices.length]!;
                const endMin = startMin + reason.duration;
                if (endMin > closeMin) continue;

                const startWall = new Date(`${dayKey}T${toHm(startMin)}:00.000Z`);
                const endWall = new Date(`${dayKey}T${toHm(endMin)}:00.000Z`);
                const interval = { start: startWall.getTime(), end: endWall.getTime() };
                if (interval.end <= interval.start) continue;

                if (!schedule.isProviderFree(provider.id, interval)) continue;
                if (!schedule.isPatientFree(patient.id, interval)) continue;

                const freeOpId = schedule.findFreeOperatory(
                  operatoryIds,
                  interval,
                  (createdToday + attempt + step) % Math.max(1, operatoryIds.length),
                );
                if (operatoryIds.length > 0 && !freeOpId) continue;

                chosenStart = startWall;
                chosenEnd = endWall;
                chosenOperatoryId = freeOpId;
                break;
              }

              if (!chosenStart || !chosenEnd) {
                skippedCollisions++;
                continue;
              }

              // Reserve immediately in memory before DB insert
              schedule.reserve({
                providerId: provider.id,
                operatoryId: chosenOperatoryId,
                patientId: patient.id,
                startMs: chosenStart.getTime(),
                endMs: chosenEnd.getTime(),
              });

              const isPast = offset < 0;
              const roll = rng.next();
              let status: string;
              if (isPast) {
                if (roll < 0.70) status = "completed";
                else if (roll < 0.82) status = "cancelled";
                else if (roll < 0.88) status = "no_show";
                else status = "confirmed";
              } else {
                if (roll < 0.70) status = "confirmed";
                else if (roll < 0.82) status = "cancelled";
                else status = "pending";
              }

              const srcRoll = rng.next();
              let source: Source = "widget";
              let bookedBy: "patient" | "staff" = "patient";
              let referrerId: string | null = null;
              let utmSource: string | null = null;
              let utmMedium: string | null = null;
              let utmCampaign: string | null = null;
              let gclid: string | null = null;
              let fbclid: string | null = null;

              if (srcRoll < 0.25) {
                source = "google_ads";
                referrerId = "1";
                utmSource = "google";
                utmMedium = "cpc";
                utmCampaign = `${c.specialty}_${c.city.toLowerCase()}_search`;
                gclid = `gclid_demo_${rng.int(100000, 999999)}`;
              } else if (srcRoll < 0.40) {
                source = "custom";
                utmSource = "instagram";
                utmMedium = "paid_social";
                utmCampaign = `${c.specialty}_ig_awareness`;
                fbclid = `fbclid_demo_${rng.int(100000, 999999)}`;
              } else if (srcRoll < 0.56) {
                source = "gbp";
                referrerId = "2";
                utmSource = "gbp";
                utmMedium = "organic";
              } else if (srcRoll < 0.72) {
                source = "website";
                referrerId = "3";
              } else if (srcRoll < 0.84) {
                source = "direct";
              } else {
                source = "staff";
                bookedBy = "staff";
              }

              const createdAt = subDays(day, rng.int(1, 10));
              const appt = await tx.appointment.create({
                data: {
                  clinicId: c.id,
                  locationId: location.id,
                  patientId: patient.id,
                  createdAt,
                  start: chosenStart,
                  end: chosenEnd,
                  reasonId: reason.id,
                  providerId: provider.id,
                  operatoryId: chosenOperatoryId,
                  patientType: reason.patientType === "existing" ? "existing" : rng.chance(0.45) ? "new" : "existing",
                  insurance: patient.hasInsurance
                    ? json({ hasInsurance: true, carrierName: patient.carrierName, networkStatus: "in_network", subscriberId: patient.memberId })
                    : json({ hasInsurance: false }),
                  answers: rng.chance(0.35) ? json({ preferredContact: "email" }) : json({}),
                  source,
                  referrerId,
                  utmSource,
                  utmMedium,
                  utmCampaign,
                  gclid,
                  fbclid,
                  consentAt: createdAt,
                  status,
                  cancelReason: status === "cancelled" ? rng.pick(["Schedule conflict", "Travel delay", "Feeling better", "Rescheduling soon"]) : null,
                  bookedBy,
                  version: 1,
                },
              });

              await tx.statusHistory.create({
                data: {
                  clinicId: c.id,
                  appointmentId: appt.id,
                  status,
                  at: createdAt,
                  by: bookedBy === "staff" ? c.staffNames.frontDesk : "Patient (online)",
                },
              });

              if (rng.chance(0.22)) {
                await tx.appointmentNote.create({
                  data: {
                    clinicId: c.id,
                    appointmentId: appt.id,
                    at: createdAt,
                    by: c.staffNames.frontDesk,
                    text: rng.pick(APPOINTMENT_NOTES),
                  },
                });
              }

              if (msgLogSample.length < 30 && rng.chance(0.18)) {
                msgLogSample.push({
                  apptId: appt.id,
                  to: patient.email,
                  event: status === "cancelled" ? "booking_cancelled" : rng.chance(0.6) ? "booking_confirmed" : "booking_reminder",
                  status: msgLogSample.length % 12 === 11 ? "failed" : msgLogSample.length % 3 === 0 ? "skipped" : "delivered",
                  at: createdAt,
                  error: msgLogSample.length % 12 === 11 ? "Simulated delivery error" : msgLogSample.length % 3 === 0 ? "skipped: demo address" : undefined,
                });
              }

              createdToday++;
              totalAppointments++;
            }
          }

          // Delivery logs
          errCtx.step = "create message logs";
          for (const ml of msgLogSample) {
            await tx.messageLog.create({
              data: {
                clinicId: c.id,
                appointmentId: ml.apptId,
                channel: "email",
                direction: "outbound",
                recipientType: "patient",
                to: ml.to,
                event: ml.event,
                subject: `${c.name}: appointment update`,
                body: `Demo notification record for ${ml.event}.`,
                status: ml.status,
                createdAt: ml.at,
                sentAt: ml.status === "delivered" ? ml.at : null,
                provider: ml.status === "delivered" ? "console" : null,
                error: ml.error ?? null,
              },
            });
          }

          // Ad spend (3 distinct calendar months)
          errCtx.step = "create ad spend";
          for (let m = 0; m < 3; m++) {
            const monthKey = monthKeyOffset(now, m);
            const base = c.currency === "INR" ? 18000 : 2200;
            await tx.adSpend.createMany({
              data: [
                { clinicId: c.id, month: monthKey, source: "google_ads", amount: Math.round(base * (0.9 + rng.next() * 0.35)) },
                { clinicId: c.id, month: monthKey, source: "custom", amount: Math.round(base * 0.55 * (0.85 + rng.next() * 0.35)) },
              ],
            });
          }

          // Widget analytics funnel
          errCtx.step = "create widget analytics";
          const steps: StepKey[] = ["reason", "provider", "datetime", "details", "insurance", "intake", "review"];
          const totalSessions = 320;
          for (let si = 0; si < totalSessions; si++) {
            const sessionAt = subDays(now, rng.int(0, 60));
            const sid = `demo_ws_${c.staffPrefix}_${si}`;
            const source: Source = rng.pick(["google_ads", "google_ads", "gbp", "website", "custom", "direct"]);
            const reason = rng.pick(reasonRows);
            const dropRoll = rng.next();
            let maxIdx = 0;
            let booked = false;
            if (dropRoll < 0.16) maxIdx = 0;
            else if (dropRoll < 0.30) maxIdx = 1;
            else if (dropRoll < 0.48) maxIdx = 2;
            else if (dropRoll < 0.64) maxIdx = 3;
            else if (dropRoll < 0.74) maxIdx = 4;
            else if (dropRoll < 0.80) maxIdx = 5;
            else {
              maxIdx = 6;
              booked = rng.chance(0.88);
            }

            const furthestStep = steps[maxIdx]!;
            await tx.widgetSession.create({
              data: {
                id: sid,
                clinicId: c.id,
                at: sessionAt,
                localHour: rng.int(8, 20),
                localWeekday: sessionAt.getDay(),
                source,
                reasonId: reason.id,
                furthestStep,
                booked,
              },
            });

            const evData: { clinicId: string; sessionId: string; name: string; step?: string; reasonId?: string; source: string; at: Date }[] = [
              { clinicId: c.id, sessionId: sid, name: "widget_opened", step: "reason", source, at: sessionAt },
            ];
            for (let k = 0; k <= maxIdx; k++) {
              evData.push({ clinicId: c.id, sessionId: sid, name: "step_viewed", step: steps[k]!, reasonId: reason.id, source, at: sessionAt });
            }
            if (booked) {
              evData.push({ clinicId: c.id, sessionId: sid, name: "booking_completed", step: "review", reasonId: reason.id, source, at: sessionAt });
            }
            await tx.widgetEvent.createMany({ data: evData });
          }

          // Support tickets
          errCtx.step = "create support tickets";
          const ticketCount = rng.int(3, 5);
          for (let ti = 0; ti < ticketCount; ti++) {
            const tpl = TICKET_TEMPLATES[ti % TICKET_TEMPLATES.length]!;
            const createdAt = subDays(now, rng.int(2, 35));
            const ticket = await tx.ticket.create({
              data: {
                clinicId: c.id,
                subject: `${tpl.subject} (${c.city})`,
                category: tpl.category,
                priority: tpl.priority,
                status: tpl.status,
                createdAt,
                createdBy: c.staffNames.manager,
                assigneeId: DEMO_PLATFORM_USERS[0]!.id,
                assigneeName: DEMO_PLATFORM_USERS[0]!.name,
                firstResponseAt: addDays(createdAt, 1),
              },
            });
            await tx.ticketMessage.createMany({
              data: [
                {
                  clinicId: c.id,
                  ticketId: ticket.id,
                  at: createdAt,
                  authorName: c.staffNames.manager,
                  authorRole: "clinic_manager",
                  body: tpl.body,
                  internal: false,
                },
                {
                  clinicId: c.id,
                  ticketId: ticket.id,
                  at: addDays(createdAt, 1),
                  authorName: DEMO_PLATFORM_USERS[0]!.name,
                  authorRole: "support_agent",
                  body: tpl.reply,
                  internal: false,
                },
              ],
            });
          }

          // Clinic invoices inside this clinic's transaction
          errCtx.step = "create invoices";
          const clinicInvoices = DEMO_INVOICES_BY_CLINIC[c.id] ?? [];
          for (const inv of clinicInvoices) {
            await tx.invoice.create({
              data: {
                clinicId: c.id,
                number: inv.number,
                amount: inv.amount,
                currency: inv.currency,
                issuedAt: subDays(now, inv.issuedDaysAgo),
                dueAt: inv.dueDaysAgo >= 0 ? subDays(now, inv.dueDaysAgo) : addDays(now, Math.abs(inv.dueDaysAgo)),
                paidAt: inv.paidDaysAgo !== null ? subDays(now, inv.paidDaysAgo) : null,
                status: inv.status,
                notes: inv.notes,
                dunningEmailsSent: inv.status === "overdue" ? 1 : 0,
              },
            });
          }

          return {
            inviteUrl: "",
            ownerEmail: "",
            appointments: totalAppointments,
            skippedCollisions,
            staff: staffDefs.map((s) => ({ email: s.email, role: s.role })),
          };
        },
        { client, timeoutMs: 120_000 },
      );

      if (c.empty) {
        greenfieldInviteUrl = clinicStats.inviteUrl;
        credentials.push({
          email: clinicStats.ownerEmail,
          role: "clinic_owner (pending invite)",
          clinic: c.name,
          url: clinicStats.inviteUrl,
        });
      } else {
        populatedClinicIds.push(c.id);
        for (const st of clinicStats.staff) {
          credentials.push({
            email: st.email,
            role: st.role,
            clinic: c.name,
            url: `${BASE_URL}/clinic/${c.slug}`,
          });
        }
        console.log(
          `Seeded ${c.name}: ${clinicStats.appointments} appointments` +
            (clinicStats.skippedCollisions > 0 ? ` (${clinicStats.skippedCollisions} skipped due to full slots)` : ""),
        );
      }
    }

    // Phase 3: Single normal audit entry (not backdated)
    errCtx.clinic = "platform";
    errCtx.step = "audit log";
    await withPlatform(
      async (tx) => {
        await tx.auditLog.create({
          data: {
            at: now,
            actorId: "demo_seed",
            actorName: "Demo Seed Script",
            actorRole: "system",
            action: "Demo data loaded",
            category: "settings",
            target: "Demo environment",
            ip: "127.0.0.1",
            details: `Seeded ${DEMO_CLINICS.length} demo clinics (${populatedClinicIds.length} populated, 1 empty)`,
          },
        });
      },
      { client, timeoutMs: 30_000 },
    );

    const uri = otpauthUrl(totpSecret, DEMO_PLATFORM_USERS[0]!.email, "Kivi Health Demo");
    const tableLines = [
      "Email | Role | Clinic | URL",
      "--- | --- | --- | ---",
      ...credentials.map((cr) => `${cr.email} | ${cr.role} | ${cr.clinic} | ${cr.url}`),
    ];

    const credText = [
      "Kivi Health Demo Credentials (DO NOT COMMIT)",
      `Generated at: ${now.toISOString()}`,
      "",
      "Password: value of DEMO_PASSWORD environment variable (not printed here).",
      `Platform 2FA TOTP URI (shared by demo.support and demo.billing): ${uri}`,
      generatedTotp ? `Generated DEMO_TOTP_SECRET: ${totpSecret}` : "Using DEMO_TOTP_SECRET from environment.",
      "",
      ...tableLines,
      "",
      greenfieldInviteUrl ? `Greenfield Family Clinic pending invite URL:\n${greenfieldInviteUrl}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const credFileSetting = process.env.DEMO_CREDENTIALS_FILE?.trim();
    const outPath = resolve(process.cwd(), credFileSetting || "demo-credentials.txt");

    console.log(`\nDemo seed completed in ${Date.now() - started} ms.`);
    console.log(tableLines.join("\n"));
    console.log(`\nPlatform 2FA otpauth URI:\n${uri}`);
    if (generatedTotp) {
      console.log(`Generated DEMO_TOTP_SECRET (save in env to keep across reseeds): ${totpSecret}`);
    }
    if (greenfieldInviteUrl) {
      console.log(`\nGreenfield Family Clinic pending owner invite:\n${greenfieldInviteUrl}`);
    }

    try {
      writeFileSync(outPath, `${credText}\n`, "utf8");
      console.log(`\nCredentials summary written to ${outPath} (gitignored).`);
    } catch (writeErr) {
      const reason = writeErr instanceof Error ? writeErr.message : String(writeErr);
      console.warn(`\nCould not write credentials file (${outPath}): ${reason}. Use the table printed above.`);
    }
  } catch (err) {
    console.error(formatDemoError(err, errCtx));
    process.exitCode = 1;
  } finally {
    await client.$disconnect();
  }
}

main();
