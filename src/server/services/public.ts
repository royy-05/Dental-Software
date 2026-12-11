import type { Clinic, ClinicInsurance, ClinicLocation, FlowConfig, Provider, Reason } from "@/types";
import { withPlatform, withTenant, type Tx } from "../db";
import { notFound } from "../errors";
import { providerInclude, reasonInclude, toClinicInsurance, toLocation, toProvider, toReason } from "../mappers";
import { loadClinicBundle } from "./clinic";
import { publishedFlow } from "./booking";
import { platformSettings } from "./notify";

export interface PublicClinicProfile {
  id: string;
  name: string;
  slug: string;
  specialty: Clinic["specialty"];
  currency: string;
  timeZone: string;
  phone: string;
  email: string;
  address: string;
  website: string;
  logoUrl: string;
  aboutText: string;
  primaryColor: string;
  welcomeText: string;
  hours: Clinic["hours"];
  allowNewPatients: boolean;
  autoConfirm: boolean;
  requireInsurance: boolean;
  minNoticeHours: number;
  bookingWindowDays: number;
  cutoffHours: number;
  showPrices: boolean;
  showBios: boolean;
  bookingPageEnabled: boolean;
  widgetEnabled: boolean;
  allowedOrigins: string[];
  policyText: string;
  selfPayAccepted: boolean;
}

export interface PublicBundle {
  status: "live" | "unavailable";
  unavailableReason?: "booking_disabled" | "setup_incomplete" | "clinic_paused";
  clinic: PublicClinicProfile;
  locations: ClinicLocation[];
  reasons: Reason[];
  providers: Provider[];
  insurances: ClinicInsurance[];
  flow: FlowConfig | null;
  platform: { maintenanceMode: boolean; poweredByText: string };
}

export type PublicSlugResolveResult =
  | { kind: "not_found" }
  | { kind: "redirect"; currentSlug: string }
  | { kind: "ok"; clinicId: string; status: string };

/**
 * Resolves a public booking/widget slug (Clinic.slug, Clinic.customSlug, or ClinicSlugHistory.oldSlug).
 * Suspended or soft-deleted clinics always return not_found (404).
 */
export async function resolvePublicSlug(rawSlug: string): Promise<PublicSlugResolveResult> {
  const normalized = rawSlug.trim().toLowerCase();
  if (!normalized) return { kind: "not_found" };

  return withPlatform(async (tx) => {
    let clinic = await tx.clinic.findFirst({
      where: { OR: [{ slug: normalized }, { customSlug: normalized }] },
      select: { id: true, slug: true, status: true, deletedAt: true },
    });

    let redirected = false;
    if (!clinic) {
      const hist = await tx.clinicSlugHistory.findUnique({
        where: { oldSlug: normalized },
        include: { clinic: { select: { id: true, slug: true, status: true, deletedAt: true } } },
      });
      if (hist?.clinic) {
        clinic = hist.clinic;
        redirected = true;
      }
    }

    if (!clinic || clinic.deletedAt || clinic.status === "suspended" || clinic.status === "churned") {
      return { kind: "not_found" };
    }

    if (redirected) {
      return { kind: "redirect", currentSlug: clinic.slug };
    }

    return { kind: "ok", clinicId: clinic.id, status: clinic.status };
  });
}

export async function resolveClinicSlug(slug: string): Promise<string> {
  const res = await resolvePublicSlug(slug);
  if (res.kind === "not_found") throw notFound("Booking page");
  if (res.kind === "redirect") {
    const again = await resolvePublicSlug(res.currentSlug);
    if (again.kind !== "ok") throw notFound("Booking page");
    return again.clinicId;
  }
  return res.clinicId;
}

function providerHasWorkingHours(p: Provider): boolean {
  if ((p.hours ?? []).some((h) => h.enabled)) return true;
  if (p.weeklyHours) {
    return Object.values(p.weeklyHours).some((d) => d.enabled);
  }
  return false;
}

export async function publicBundle(
  tx: Tx,
  clinicId: string,
  channel: "booking_page" | "widget" = "booking_page",
): Promise<PublicBundle> {
  const [{ clinic }, clinicRow, flow, locRows, reasonRows, providerRows, insuranceRows, platform] = await Promise.all([
    loadClinicBundle(tx, clinicId),
    tx.clinic.findUniqueOrThrow({
      where: { id: clinicId },
      select: {
        aboutText: true,
        bookingPageEnabled: true,
        widgetEnabled: true,
        showPrices: true,
        showBios: true,
        requireInsurance: true,
        cutoffHours: true,
        allowedOrigins: true,
        insuranceSettings: true,
        website: true,
        logoUrl: true,
      },
    }),
    publishedFlow(tx, clinicId),
    tx.location.findMany({ where: { active: true }, orderBy: { order: "asc" } }),
    tx.reason.findMany({ include: reasonInclude, orderBy: { order: "asc" } }),
    tx.provider.findMany({ include: providerInclude, orderBy: { order: "asc" } }),
    tx.clinicInsurance.findMany({ orderBy: { name: "asc" } }),
    platformSettings(tx),
  ]);

  const locations = locRows.map(toLocation);
  const allProviders = providerRows.map(toProvider).filter((p) => p.active && p.showOnline);
  const providersWithHours = allProviders.filter(providerHasWorkingHours);
  const activeReasons = reasonRows
    .map(toReason)
    .filter((r) => r.active && r.visibility === "online")
    .map((r) => ({ ...r, price: clinicRow.showPrices ? r.price : null }));

  const validProviderIds = new Set(providersWithHours.map((p) => p.id));
  const bookableReasons = activeReasons.filter((r) => r.providerIds.some((pid) => validProviderIds.has(pid)));

  const insSettings = (clinicRow.insuranceSettings as { acceptOtherInsurance?: boolean }) ?? {};
  const branding = (clinic.branding as { primaryColor?: string }) ?? {};
  const rules = flow?.rules;
  const isClinicActive = !clinic.deletedAt && ["active", "trial"].includes(clinic.status);
  const channelEnabled = channel === "widget" ? clinicRow.widgetEnabled : clinicRow.bookingPageEnabled && clinicRow.widgetEnabled;
  const setupComplete = locations.length > 0 && providersWithHours.length > 0 && bookableReasons.length > 0;

  let status: "live" | "unavailable" = "live";
  let unavailableReason: PublicBundle["unavailableReason"];
  if (!isClinicActive) {
    status = "unavailable";
    unavailableReason = "clinic_paused";
  } else if (!channelEnabled) {
    status = "unavailable";
    unavailableReason = "booking_disabled";
  } else if (!setupComplete) {
    status = "unavailable";
    unavailableReason = "setup_incomplete";
  }

  return {
    status,
    unavailableReason,
    clinic: {
      id: clinic.id,
      name: clinic.name,
      slug: clinic.slug,
      specialty: clinic.specialty,
      currency: clinic.currency ?? "AED",
      timeZone: clinic.timeZone,
      phone: clinic.phone,
      email: clinic.email,
      address: clinic.address,
      website: clinicRow.website ?? "",
      logoUrl: clinicRow.logoUrl ?? clinic.branding.logoUrl ?? "",
      aboutText: clinicRow.aboutText ?? "",
      primaryColor: branding.primaryColor ?? "#0D4F4B",
      welcomeText: flow?.messages.patientInfo ?? "",
      hours: clinic.hours,
      allowNewPatients: rules?.acceptingPatients ?? true,
      autoConfirm: !(clinic.settings.confirmation?.sendConfirmPrompt ?? false),
      requireInsurance: clinicRow.requireInsurance,
      minNoticeHours: rules?.minNoticeHours ?? 2,
      bookingWindowDays: rules?.bookingWindowDays ?? 60,
      cutoffHours: clinicRow.cutoffHours ?? rules?.cancellationWindowHours ?? 24,
      showPrices: clinicRow.showPrices,
      showBios: clinicRow.showBios,
      bookingPageEnabled: clinicRow.bookingPageEnabled,
      widgetEnabled: clinicRow.widgetEnabled,
      allowedOrigins: clinicRow.allowedOrigins ?? [],
      policyText: clinic.settings.legal?.termsText ?? "",
      selfPayAccepted: insSettings.acceptOtherInsurance ?? true,
    },
    locations,
    reasons: bookableReasons,
    providers: allProviders.map((p) => ({
      ...p,
      externalId: "",
      breaks: [],
      timeOff: [],
      bio: clinicRow.showBios ? p.bio : "",
    })),
    insurances: insuranceRows.map(toClinicInsurance),
    flow,
    platform: {
      maintenanceMode: platform?.maintenanceMode ?? false,
      poweredByText: platform?.branding.poweredByText ?? "Powered by Kivi Health",
    },
  };
}

export async function publicBundleForSlug(
  slug: string,
  channel: "booking_page" | "widget" = "booking_page",
): Promise<(PublicBundle & { clinicId: string }) | { kind: "redirect"; currentSlug: string }> {
  const res = await resolvePublicSlug(slug);
  if (res.kind === "not_found") throw notFound("Booking page");
  if (res.kind === "redirect") return { kind: "redirect", currentSlug: res.currentSlug };
  const b = await withTenant(res.clinicId, (tx) => publicBundle(tx, res.clinicId, channel));
  return { ...b, clinicId: res.clinicId };
}
