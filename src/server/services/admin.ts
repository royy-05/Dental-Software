import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { defaultClinicSettings, defaultFlow, defaultInsuranceSettings, weeklyHours } from "@/lib/clinic-defaults";
import type { Tx } from "../db";
import { audit, type Actor } from "../audit";
import { badRequest, conflict, notFound } from "../errors";
import { json } from "../mappers";
import { createClinicOwnerInvite } from "../auth/accounts";
import { zSlug } from "@/lib/schemas";
import { z as zod } from "zod";

export const registerClinicSchema = zod.object({
  name: zod.string().trim().min(1, "Clinic name is required").max(120),
  slug: zSlug,
  specialty: zod.enum(["dental", "physio", "dermatology"]).default("dental"),
  country: zod.string().trim().min(1, "Country is required").max(80),
  timeZone: zod.string().trim().min(3, "Time zone is required").max(60),
  currency: zod.string().trim().min(3).max(10).default("USD"),
  phone: zod.string().trim().max(40).default(""),
  address: zod.string().trim().max(300).default(""),
  planId: zod.string().min(1).max(64),
  groupId: zod.string().min(1).max(64).optional().nullable(),
  ownerName: zod.string().trim().min(1, "Owner name is required").max(120),
  ownerEmail: zod.string().trim().toLowerCase().email("Valid owner email required").max(254),
});

export async function slugTaken(tx: Tx, slug: string, exceptId?: string) {
  const row = await tx.clinic.findFirst({
    where: { OR: [{ slug }, { customSlug: slug }], NOT: exceptId ? { id: exceptId } : undefined },
    select: { id: true },
  });
  if (row) return true;
  const hist = await tx.clinicSlugHistory.findFirst({
    where: { oldSlug: slug, NOT: exceptId ? { clinicId: exceptId } : undefined },
    select: { id: true },
  });
  return !!hist;
}

export async function registerClinic(
  tx: Tx,
  input: z.infer<typeof registerClinicSchema>,
  actor: Actor,
  now = new Date(),
): Promise<{ clinicId: string; emailLogId: string; inviteId: string }> {
  if (await slugTaken(tx, input.slug)) throw conflict(`Booking slug "${input.slug}" is already taken.`);
  const plan = await tx.plan.findUnique({ where: { id: input.planId } });
  if (!plan) throw badRequest(`Unknown plan "${input.planId}".`);
  if (input.groupId) {
    const g = await tx.clinicGroup.findUnique({ where: { id: input.groupId } });
    if (!g) throw badRequest("Unknown clinic group.");
  }

  const clinic = await tx.clinic.create({
    data: {
      name: input.name,
      slug: input.slug,
      specialty: input.specialty,
      status: "active",
      planId: input.planId,
      groupId: input.groupId ?? null,
      country: input.country,
      currency: input.currency.toUpperCase(),
      timeZone: input.timeZone,
      phone: input.phone,
      email: input.ownerEmail,
      address: input.address,
      description: "",
      branding: json({ headerColor: "#0B2E2B", primaryColor: "#0D4F4B", secondaryColor: "#E8F1EF", theme: "full_page" }),
      hours: json(weeklyHours()),
      settings: json(defaultClinicSettings(input.ownerEmail)),
      insuranceSettings: json(defaultInsuranceSettings()),
      rwg: json({ enabled: false, websiteUrl: "", feedStatus: "off" }),
      pms: json({ name: "None", connected: false }),
      createdAt: now,
    },
  });

  const flowCfg = defaultFlow(input.specialty);
  await tx.clinicFlow.create({ data: { clinicId: clinic.id, draft: json(flowCfg), publishedVersion: 1 } });
  await tx.flowVersion.create({
    data: { clinicId: clinic.id, version: 1, publishedBy: actor.name, note: "Initial clinic registration", config: json(flowCfg) },
  });

  const globalTemplates = await tx.messageTemplate.findMany({ where: { clinicId: null, channel: "email", archived: false } });
  if (globalTemplates.length) {
    await tx.messageTemplate.createMany({
      data: globalTemplates.map((t) => ({
        clinicId: clinic.id,
        event: t.event,
        channel: "email",
        name: t.name,
        category: t.category,
        subject: t.subject,
        body: t.body,
        enabled: t.enabled,
      })),
      skipDuplicates: true,
    });
  }

  await tx.operatory.create({ data: { clinicId: clinic.id, name: "Room 1", active: true, order: 0 } });
  const names = ["Google Ads", "Google Business Profile", "Reserve with Google", "Website"];
  const types = ["google_ads", "gbp", "rwg", "website"];
  await tx.referrer.createMany({
    data: names.map((name, i) => ({ clinicId: clinic.id, publicId: i + 1, name, sourceType: types[i] })),
  });

  const invite = await createClinicOwnerInvite(tx, actor, {
    clinicId: clinic.id,
    clinicName: clinic.name,
    email: input.ownerEmail,
    name: input.ownerName,
  });

  await audit(tx, actor, {
    action: "Registered clinic",
    category: "clinic",
    target: clinic.name,
    clinicId: clinic.id,
    after: {
      slug: clinic.slug,
      country: clinic.country,
      timeZone: clinic.timeZone,
      currency: clinic.currency,
      planId: clinic.planId,
      ownerEmail: input.ownerEmail,
    } as Prisma.InputJsonValue,
  });

  return { clinicId: clinic.id, emailLogId: invite.emailLogId, inviteId: invite.inviteId };
}

export async function cloneClinicSettings(tx: Tx, fromId: string, toId: string, actor: Actor) {
  const [from, to] = await Promise.all([tx.clinic.findUnique({ where: { id: fromId } }), tx.clinic.findUnique({ where: { id: toId } })]);
  if (!from || !to) throw notFound("Clinic");
  const settings = from.settings as { notifications: Record<string, unknown> };
  await tx.clinic.update({
    where: { id: toId },
    data: {
      branding: json(from.branding),
      hours: json(from.hours),
      insuranceSettings: json(from.insuranceSettings),
      settings: json({ ...settings, notifications: { ...settings.notifications, clinicAlertEmail: to.email } }),
    },
  });
  const srcFlow = await tx.clinicFlow.findUnique({ where: { clinicId: fromId } });
  const srcVersion = srcFlow
    ? await tx.flowVersion.findUnique({ where: { clinicId_version: { clinicId: fromId, version: srcFlow.publishedVersion } } })
    : null;
  if (srcVersion) {
    const destFlow = await tx.clinicFlow.findUnique({ where: { clinicId: toId } });
    const nextVersion = (destFlow?.publishedVersion ?? 0) + 1;
    await tx.clinicFlow.upsert({
      where: { clinicId: toId },
      create: { clinicId: toId, draft: json(srcVersion.config), publishedVersion: nextVersion },
      update: { draft: json(srcVersion.config), publishedVersion: nextVersion },
    });
    await tx.flowVersion.create({
      data: {
        clinicId: toId,
        version: nextVersion,
        publishedBy: actor.name,
        note: `Cloned settings from ${from.name}`,
        config: json(srcVersion.config),
      },
    });
  }
  await audit(tx, actor, {
    action: "Cloned clinic settings",
    category: "clinic",
    target: to.name,
    clinicId: to.id,
    details: `Source: ${from.name}`,
  });
}
