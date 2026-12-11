import { z } from "zod";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { json } from "@/server/mappers";
import { defaultClinicSettings, defaultFlow } from "@/lib/clinic-defaults";
import { FEATURES } from "@/lib/features";
import type { ClinicSettings, FlowConfig } from "@/types";
import { zColor, zText } from "@/lib/schemas";

export const GET = handler(
  { summary: "Booking widget configuration, rules and preview embed snippet", access: { kind: "clinic", permission: "settings:manage" } },
  async ({ clinicId }) =>
    withTenant(clinicId, async (tx) => {
      const clinic = await tx.clinic.findUniqueOrThrow({ where: { id: clinicId } });
      const flow = await tx.clinicFlow.findUnique({ where: { clinicId } });
      const branding = (clinic.branding as { primaryColor?: string; headerColor?: string }) ?? {};
      const settings = (clinic.settings as unknown as ClinicSettings) ?? defaultClinicSettings(clinic.email);
      const flowCfg = (flow?.draft as unknown as FlowConfig | undefined) ?? defaultFlow((clinic.specialty as "dental" | "physio" | "dermatology") ?? "dental");
      const insuranceStep = flowCfg.steps.find((s) => s.key === "insurance");

      const baseUrl = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
      return {
        widgetLive: FEATURES.patientWidget,
        slug: clinic.slug,
        bookingUrl: `${baseUrl}/book/${clinic.slug}`,
        scriptTag: `<script src="${baseUrl}/embed.js" data-clinic="${clinic.slug}" data-mode="inline"></script>`,
        primaryColor: branding.primaryColor ?? "#0D4F4B",
        logoUrl: clinic.logoUrl ?? "",
        welcomeText: flowCfg.messages.patientInfo ?? "",
        minNoticeHours: flowCfg.rules.minNoticeHours ?? 2,
        bookingWindowDays: flowCfg.rules.bookingWindowDays ?? 60,
        autoConfirm: !settings.confirmation?.sendConfirmPrompt,
        allowNewPatients: flowCfg.rules.acceptingPatients ?? true,
        requireInsurance: insuranceStep?.enabled ?? true,
        policyText: settings.legal?.termsText ?? "",
        cancellationWindowHours: flowCfg.rules.cancellationWindowHours ?? 24,
      };
    }),
);

const putSchema = z.object({
  primaryColor: zColor,
  logoUrl: z.string().trim().max(2048).default(""),
  welcomeText: zText(2000),
  minNoticeHours: z.number().int().min(0).max(720),
  bookingWindowDays: z.number().int().min(1).max(730),
  autoConfirm: z.boolean(),
  allowNewPatients: z.boolean(),
  requireInsurance: z.boolean(),
  policyText: zText(10_000),
  cancellationWindowHours: z.number().int().min(0).max(720),
});

export const PUT = handler(
  { summary: "Save booking widget settings and booking rules", access: { kind: "clinic", permission: "settings:manage" }, body: putSchema },
  async ({ clinicId, body, actor }) =>
    withTenant(clinicId, async (tx) => {
      const clinic = await tx.clinic.findUniqueOrThrow({ where: { id: clinicId } });
      const flow = await tx.clinicFlow.findUnique({ where: { clinicId } });
      const branding = { ...(clinic.branding as Record<string, unknown>), primaryColor: body.primaryColor, logoUrl: body.logoUrl || undefined };
      const settings = (clinic.settings as unknown as ClinicSettings) ?? defaultClinicSettings(clinic.email);
      const nextSettings: ClinicSettings = {
        ...settings,
        confirmation: { ...settings.confirmation, sendConfirmPrompt: !body.autoConfirm },
        legal: { ...settings.legal, termsText: body.policyText },
      };

      const flowCfg = (flow?.draft as unknown as FlowConfig | undefined) ?? defaultFlow((clinic.specialty as "dental" | "physio" | "dermatology") ?? "dental");
      const nextFlow: FlowConfig = {
        ...flowCfg,
        steps: flowCfg.steps.map((s) => (s.key === "insurance" ? { ...s, enabled: body.requireInsurance } : s)),
        messages: { ...flowCfg.messages, patientInfo: body.welcomeText },
        rules: {
          ...flowCfg.rules,
          minNoticeHours: body.minNoticeHours,
          bookingWindowDays: body.bookingWindowDays,
          acceptingPatients: body.allowNewPatients,
          cancellationWindowHours: body.cancellationWindowHours,
        },
      };

      await tx.clinic.update({
        where: { id: clinicId },
        data: { branding: json(branding), logoUrl: body.logoUrl || null, settings: json(nextSettings) },
      });

      const ver = flow?.publishedVersion ?? 1;
      await tx.clinicFlow.upsert({
        where: { clinicId },
        create: { clinicId, draft: json(nextFlow), publishedVersion: ver, draftUpdatedAt: new Date() },
        update: { draft: json(nextFlow), draftUpdatedAt: new Date() },
      });
      await tx.flowVersion.upsert({
        where: { clinicId_version: { clinicId, version: ver } },
        create: { clinicId, version: ver, publishedBy: actor.name, note: "Widget settings updated", config: json(nextFlow) },
        update: { config: json(nextFlow) },
      });

      await audit(tx, actor, {
        action: "Updated booking widget settings",
        category: "settings",
        target: "Booking widget",
        clinicId,
        after: { autoConfirm: body.autoConfirm, minNoticeHours: body.minNoticeHours, bookingWindowDays: body.bookingWindowDays },
      });

      return { ok: true };
    }),
);
