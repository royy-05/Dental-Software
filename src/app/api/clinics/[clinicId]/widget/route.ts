import { z } from "zod";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { badRequest } from "@/server/errors";
import { json } from "@/server/mappers";
import { defaultClinicSettings, defaultFlow } from "@/lib/clinic-defaults";
import { FEATURES } from "@/lib/features";
import type { ClinicSettings, FlowConfig } from "@/types";
import { zColor, zText } from "@/lib/schemas";

function normalizeAllowedOrigins(rawList: string[]): string[] {
  const out: string[] = [];
  for (const item of rawList) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    let url: URL;
    try {
      url = new URL(trimmed);
    } catch {
      throw badRequest(`Invalid website URL "${trimmed}". Enter a full origin like https://example.com`);
    }
    const isLocal = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol !== "https:" && !(isLocal && url.protocol === "http:")) {
      throw badRequest(`Allowed website "${trimmed}" must use https://.`);
    }
    if (!out.includes(url.origin)) out.push(url.origin);
  }
  return out;
}

export const GET = handler(
  { summary: "Booking widget configuration, readiness checks, allowed websites and embed snippets", access: { kind: "clinic", permission: "settings:manage" } },
  async ({ clinicId }) =>
    withTenant(clinicId, async (tx) => {
      const [clinic, flow, activeLocations, activeProviders, activeReasons] = await Promise.all([
        tx.clinic.findUniqueOrThrow({ where: { id: clinicId } }),
        tx.clinicFlow.findUnique({ where: { clinicId } }),
        tx.location.count({ where: { active: true } }),
        tx.provider.findMany({
          where: { active: true, showOnline: true },
          include: { hours: { where: { enabled: true }, select: { id: true } }, reasons: { select: { reasonId: true } } },
        }),
        tx.reason.findMany({
          where: { active: true, visibility: "online" },
          include: { providers: { select: { providerId: true } } },
        }),
      ]);

      const providersWithHours = activeProviders.filter((p) => {
        if (p.hours.length > 0) return true;
        const wh = (p.weeklyHours as Record<string, { enabled?: boolean }> | null) ?? {};
        return Object.values(wh).some((d) => !!d?.enabled);
      });
      const validProviderIds = new Set(providersWithHours.map((p) => p.id));
      const hasLinkedReason = activeReasons.some((r) => r.providers.some((rp) => validProviderIds.has(rp.providerId)));

      const clinicActive = !clinic.deletedAt && ["active", "trial"].includes(clinic.status);
      const hasLocation = activeLocations > 0;
      const hasProviderWithHours = providersWithHours.length > 0;
      const setupComplete = clinicActive && hasLocation && hasProviderWithHours && hasLinkedReason;

      const branding = (clinic.branding as { primaryColor?: string }) ?? {};
      const settings = (clinic.settings as unknown as ClinicSettings) ?? defaultClinicSettings(clinic.email);
      const flowCfg = (flow?.draft as unknown as FlowConfig | undefined) ?? defaultFlow((clinic.specialty as "dental" | "physio" | "dermatology") ?? "dental");
      const baseUrl = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
      const color = branding.primaryColor ?? "#0D4F4B";

      return {
        widgetLive: FEATURES.widget && setupComplete && clinic.widgetEnabled,
        bookingPageLive: FEATURES.bookingPage && setupComplete && clinic.widgetEnabled && clinic.bookingPageEnabled,
        setupChecks: {
          clinicActive,
          hasLocation,
          hasProviderWithHours,
          hasLinkedReason,
          widgetEnabled: clinic.widgetEnabled,
          bookingPageEnabled: clinic.bookingPageEnabled,
        },
        slug: clinic.slug,
        bookingUrl: `${baseUrl}/book/${clinic.slug}`,
        widgetPreviewUrl: `/widget/${clinic.slug}`,
        inlineScript: `<div id="kivi-booking"></div>\n<script src="${baseUrl}/embed.js" data-clinic="${clinic.slug}" data-mode="inline" data-target="#kivi-booking" async></script>`,
        popupScript: `<button type="button" data-kivi-open>Book Appointment</button>\n<script src="${baseUrl}/embed.js" data-clinic="${clinic.slug}" data-mode="popup" data-target="[data-kivi-open]" async></script>`,
        buttonScript: `<script src="${baseUrl}/embed.js" data-clinic="${clinic.slug}" data-mode="button" data-button-text="Book Online" data-color="${color}" async></script>`,
        primaryColor: color,
        logoUrl: clinic.logoUrl ?? "",
        welcomeText: flowCfg.messages.patientInfo ?? "",
        aboutText: clinic.aboutText ?? "",
        minNoticeHours: flowCfg.rules.minNoticeHours ?? 2,
        bookingWindowDays: flowCfg.rules.bookingWindowDays ?? 60,
        autoConfirm: !settings.confirmation?.sendConfirmPrompt,
        allowNewPatients: flowCfg.rules.acceptingPatients ?? true,
        requireInsurance: clinic.requireInsurance,
        policyText: settings.legal?.termsText ?? "",
        cutoffHours: clinic.cutoffHours ?? flowCfg.rules.cancellationWindowHours ?? 24,
        bookingPageEnabled: clinic.bookingPageEnabled,
        widgetEnabled: clinic.widgetEnabled,
        showPrices: clinic.showPrices,
        showBios: clinic.showBios,
        allowedOrigins: clinic.allowedOrigins ?? [],
      };
    }),
);

const putSchema = z.object({
  primaryColor: zColor,
  logoUrl: z.string().trim().max(2048).default(""),
  welcomeText: zText(2000).default(""),
  aboutText: zText(1000).default(""),
  minNoticeHours: z.number().int().min(0).max(720),
  bookingWindowDays: z.number().int().min(1).max(730),
  autoConfirm: z.boolean(),
  allowNewPatients: z.boolean(),
  requireInsurance: z.boolean(),
  policyText: zText(10_000).default(""),
  cutoffHours: z.number().int().min(0).max(720),
  bookingPageEnabled: z.boolean(),
  widgetEnabled: z.boolean(),
  showPrices: z.boolean(),
  showBios: z.boolean(),
  allowedOrigins: z.array(z.string().trim().max(300)).max(50).default([]),
});

export const PUT = handler(
  { summary: "Save booking widget, booking page visibility, allowed origins and booking rules", access: { kind: "clinic", permission: "settings:manage" }, body: putSchema },
  async ({ clinicId, body, actor }) => {
    const cleanOrigins = normalizeAllowedOrigins(body.allowedOrigins);
    return withTenant(clinicId, async (tx) => {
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
          cancellationWindowHours: body.cutoffHours,
        },
      };

      await tx.clinic.update({
        where: { id: clinicId },
        data: {
          branding: json(branding),
          logoUrl: body.logoUrl || null,
          settings: json(nextSettings),
          aboutText: body.aboutText,
          bookingPageEnabled: body.bookingPageEnabled,
          widgetEnabled: body.widgetEnabled,
          showPrices: body.showPrices,
          showBios: body.showBios,
          requireInsurance: body.requireInsurance,
          cutoffHours: body.cutoffHours,
          allowedOrigins: cleanOrigins,
        },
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
        action: "Updated booking widget & public page settings",
        category: "settings",
        target: "Booking widget",
        clinicId,
        after: {
          widgetEnabled: body.widgetEnabled,
          bookingPageEnabled: body.bookingPageEnabled,
          cutoffHours: body.cutoffHours,
          allowedOrigins: cleanOrigins,
        },
      });

      return { ok: true };
    });
  },
);
