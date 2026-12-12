"use client";

import { useQuery } from "@tanstack/react-query";
import type {
  Appointment,
  AuditEntry,
  ClinicInsurance,
  ClinicLocation,
  Holiday,
  InsuranceCarrier,
  Invoice,
  MessageTemplate,
  Plan,
  Provider,
  Reason,
  Role,
  ScheduleOverride,
  Ticket,
  User,
} from "@/types";
import type { Slot } from "@/lib/slots";
import { fromWall } from "@/lib/time";
import { api } from "./client";
import { qk, useClinicId } from "./session";

// ---------- Overview ----------

export interface ClinicOverview {
  clinic: { id: string; name: string; slug: string; timeZone: string; currency: string; country: string };
  todayKey: string;
  counts: {
    today: number;
    next7Days: number;
    pendingApprovals: number;
    recentCancellations: number;
  };
  upcomingToday: Appointment[];
  recentCancellations: Appointment[];
  checklist: { key: string; label: string; done: boolean; href: string }[];
  completedSteps: number;
}

export function useClinicOverview() {
  const clinicId = useClinicId();
  return useQuery({
    queryKey: qk.clinicRes(clinicId, "overview"),
    queryFn: () => api<ClinicOverview>(`/api/clinics/${clinicId}/overview`),
    enabled: !!clinicId,
    staleTime: 15_000,
  });
}

// ---------- Locations ----------

export function useLocations() {
  const clinicId = useClinicId();
  return useQuery({
    queryKey: qk.clinicRes(clinicId, "locations"),
    queryFn: () => api<ClinicLocation[]>(`/api/clinics/${clinicId}/locations`),
    enabled: !!clinicId,
    staleTime: 30_000,
  });
}

// ---------- Providers & Reasons ----------

export function useProviders() {
  const clinicId = useClinicId();
  return useQuery({
    queryKey: qk.clinicRes(clinicId, "providers"),
    queryFn: () => api<Provider[]>(`/api/clinics/${clinicId}/providers`),
    enabled: !!clinicId,
    staleTime: 30_000,
  });
}

export interface LibraryReasonItem {
  id: string;
  name: string;
  description: string;
  category: string;
  duration: number;
  patientType: string;
  specialty: string;
}

export function useReasons() {
  const clinicId = useClinicId();
  return useQuery({
    queryKey: qk.clinicRes(clinicId, "reasons"),
    queryFn: () => api<Reason[]>(`/api/clinics/${clinicId}/reasons`),
    enabled: !!clinicId,
    staleTime: 30_000,
  });
}

export function useLibraryReasons() {
  const clinicId = useClinicId();
  return useQuery({
    queryKey: qk.clinicRes(clinicId, "library-reasons"),
    queryFn: () => api<LibraryReasonItem[]>(`/api/clinics/${clinicId}/reasons/import-library`),
    enabled: !!clinicId,
    staleTime: 5 * 60_000,
  });
}

// ---------- Schedule & Slots ----------

export interface ClinicScheduleData {
  settings: { slotInterval: number; bufferMinutes: number };
  timeZone: string;
  locations: ClinicLocation[];
  providers: Provider[];
  reasons: Reason[];
  holidays: Holiday[];
  blockouts: { id: string; label: string; start: string; end: string; providerId?: string; locationId?: string }[];
  overrides: ScheduleOverride[];
}

export function useSchedule() {
  const clinicId = useClinicId();
  return useQuery({
    queryKey: qk.clinicRes(clinicId, "schedule"),
    queryFn: () => api<ClinicScheduleData>(`/api/clinics/${clinicId}/schedule`),
    enabled: !!clinicId,
    staleTime: 15_000,
  });
}

export interface SlotDto {
  start: string;
  end: string;
  providerId: string;
  locationId?: string;
}
export const toSlot = (s: SlotDto): Slot => ({
  start: fromWall(s.start),
  end: fromWall(s.end),
  providerId: s.providerId,
  operatoryId: s.locationId,
});

export function useStaffSlots(p: { reasonId?: string; date: string; providerId?: string; locationId?: string; ignoreAppointmentId?: string }) {
  const clinicId = useClinicId();
  const qs = new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][]).toString();
  return useQuery({
    queryKey: qk.clinicRes(clinicId, "slots", p),
    queryFn: async () => (await api<SlotDto[]>(`/api/clinics/${clinicId}/slots?${qs}`)).map(toSlot),
    enabled: !!clinicId && !!p.reasonId && !!p.date,
    staleTime: 5_000,
  });
}

export function useSchedulePreview(p: { date: string; reasonId?: string; providerId?: string; locationId?: string }) {
  const clinicId = useClinicId();
  const qs = new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][]).toString();
  return useQuery({
    queryKey: qk.clinicRes(clinicId, "schedule-preview", p),
    queryFn: () => api<{ date: string; timeZone: string; reasonId: string | null; slots: SlotDto[] }>(`/api/clinics/${clinicId}/schedule/preview?${qs}`),
    enabled: !!clinicId && !!p.date,
    staleTime: 5_000,
  });
}

// ---------- Appointments ----------

export interface AppointmentFilterParams {
  from?: string;
  to?: string;
  status?: string;
  providerId?: string;
  locationId?: string;
  reasonId?: string;
  q?: string;
}

export function useAppointments(filter: AppointmentFilterParams = {}, opts: { enabled?: boolean; refetchInterval?: number } = {}) {
  const clinicId = useClinicId();
  const qs = new URLSearchParams(
    Object.entries(filter).filter(([, v]) => v !== undefined && v !== "" && v !== "all") as [string, string][],
  ).toString();
  return useQuery({
    queryKey: qk.clinicRes(clinicId, "appointments", filter),
    queryFn: () => api<Appointment[]>(`/api/clinics/${clinicId}/appointments${qs ? `?${qs}` : ""}`),
    enabled: !!clinicId && opts.enabled !== false,
    refetchInterval: opts.refetchInterval,
    staleTime: 10_000,
  });
}

export function useAppointment(id: string | null) {
  const clinicId = useClinicId();
  return useQuery({
    queryKey: qk.clinicRes(clinicId, "appointment", id),
    queryFn: () => api<Appointment>(`/api/clinics/${clinicId}/appointments/${id}`),
    enabled: !!clinicId && !!id,
    staleTime: 0,
  });
}

// ---------- Patients ----------

export interface ClinicPatientItem {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  dob: string;
  gender: string;
  notes: string;
  insurance: { carrier: string; memberId: string };
  createdAt: string;
  updatedAt: string;
  _count?: { appointments: number };
}

export interface ClinicPatientDetail extends ClinicPatientItem {
  appointments: Appointment[];
}

export function usePatients(q = "", includeDeleted = false) {
  const clinicId = useClinicId();
  const qs = new URLSearchParams({
    ...(q.trim() ? { q: q.trim() } : {}),
    ...(includeDeleted ? { includeDeleted: "1" } : {}),
  }).toString();
  return useQuery({
    queryKey: qk.clinicRes(clinicId, "patients", q, includeDeleted),
    queryFn: async () => {
      const res = await api<ClinicPatientItem[] | { items: ClinicPatientItem[] }>(`/api/clinics/${clinicId}/patients${qs ? `?${qs}` : ""}`);
      return Array.isArray(res) ? res : (res.items ?? []);
    },
    enabled: !!clinicId,
    staleTime: 15_000,
  });
}

export function usePatient(id: string | null) {
  const clinicId = useClinicId();
  return useQuery({
    queryKey: qk.clinicRes(clinicId, "patient", id),
    queryFn: () => api<ClinicPatientDetail>(`/api/clinics/${clinicId}/patients/${id}`),
    enabled: !!clinicId && !!id,
    staleTime: 0,
  });
}

// ---------- Insurances ----------

export function useInsurances() {
  const clinicId = useClinicId();
  return useQuery({
    queryKey: qk.clinicRes(clinicId, "insurances"),
    queryFn: () =>
      api<{
        selfPayAccepted: boolean;
        insurances: ClinicInsurance[];
        carriers: InsuranceCarrier[];
      }>(`/api/clinics/${clinicId}/insurances`),
    enabled: !!clinicId,
    staleTime: 30_000,
  });
}

// ---------- Widget Settings ----------

export interface ClinicWidgetResponse {
  widgetLive: boolean;
  bookingPageLive: boolean;
  setupChecks: {
    clinicActive: boolean;
    hasLocation: boolean;
    hasProviderWithHours: boolean;
    hasLinkedReason: boolean;
    widgetEnabled: boolean;
    bookingPageEnabled: boolean;
  };
  slug: string;
  bookingUrl: string;
  widgetPreviewUrl: string;
  inlineScript: string;
  popupScript: string;
  buttonScript: string;
  primaryColor: string;
  logoUrl: string;
  welcomeText: string;
  aboutText: string;
  minNoticeHours: number;
  bookingWindowDays: number;
  autoConfirm: boolean;
  allowNewPatients: boolean;
  requireInsurance: boolean;
  policyText: string;
  cutoffHours: number;
  bookingPageEnabled: boolean;
  widgetEnabled: boolean;
  showPrices: boolean;
  showBios: boolean;
  allowedOrigins: string[];
}

export function useWidgetSettings() {
  const clinicId = useClinicId();
  return useQuery({
    queryKey: qk.clinicRes(clinicId, "widget"),
    queryFn: () => api<ClinicWidgetResponse>(`/api/clinics/${clinicId}/widget`),
    enabled: !!clinicId,
    staleTime: 30_000,
  });
}

// ---------- Templates ----------

export function useTemplates() {
  const clinicId = useClinicId();
  return useQuery({
    queryKey: qk.clinicRes(clinicId, "templates"),
    queryFn: () => api<MessageTemplate[]>(`/api/clinics/${clinicId}/templates`),
    enabled: !!clinicId,
    staleTime: 30_000,
  });
}

// ---------- Analytics ----------

export interface ClinicAnalyticsData {
  from: string;
  to: string;
  summary: {
    totalBookings: number;
    confirmed: number;
    completed: number;
    cancelled: number;
    pending: number;
    noShows: number;
    noShowRate: number;
    newPatients: number;
    returningPatients: number;
  };
  overTime: { day: string; total: number; confirmed: number; completed: number; cancelled: number; noShow: number }[];
  byStatus: { status: string; count: number }[];
  bySource: { source: string; count: number }[];
  topReasons: { id: string; name: string; count: number }[];
  topProviders: { id: string; name: string; count: number }[];
}

export function useClinicAnalytics(filter: { from?: string; to?: string; days?: number } = {}) {
  const clinicId = useClinicId();
  const qs = new URLSearchParams(
    Object.entries(filter)
      .filter(([, v]) => v !== undefined && v !== "")
      .map(([k, v]) => [k, String(v)]),
  ).toString();
  return useQuery({
    queryKey: qk.clinicRes(clinicId, "analytics", filter),
    queryFn: () => api<ClinicAnalyticsData>(`/api/clinics/${clinicId}/analytics${qs ? `?${qs}` : ""}`),
    enabled: !!clinicId,
    staleTime: 30_000,
  });
}

// ---------- Team ----------

export type ClinicUser = User & { membershipId: string; membershipStatus?: string };
export interface ClinicPendingInvite {
  id: string;
  email: string;
  name?: string;
  role: Role;
  invitedByName: string;
  createdAt: string;
  expiresAt: string;
  expired?: boolean;
}

export function useClinicTeam() {
  const clinicId = useClinicId();
  return useQuery({
    queryKey: qk.clinicRes(clinicId, "users"),
    queryFn: () => api<{ members: ClinicUser[]; invites: ClinicPendingInvite[] }>(`/api/clinics/${clinicId}/users`),
    enabled: !!clinicId,
    staleTime: 15_000,
  });
}

// ---------- Billing & Audit (Settings) ----------

export function useClinicBilling(enabled = true) {
  const clinicId = useClinicId();
  return useQuery({
    queryKey: qk.clinicRes(clinicId, "billing"),
    queryFn: () =>
      api<{
        plan: Pick<Plan, "id" | "name" | "description" | "priceMonthly" | "currency" | "billingPeriod" | "limits"> | null;
        clinicCurrency: string;
        clinicStatus: string;
        invoices: Invoice[];
      }>(`/api/clinics/${clinicId}/billing`),
    enabled: !!clinicId && enabled,
    staleTime: 60_000,
  });
}

export function useClinicAudit(
  filter: { category?: string; q?: string; from?: string; to?: string; page?: number; pageSize?: number } = {},
  enabled = true,
) {
  const clinicId = useClinicId();
  const qs = new URLSearchParams(
    Object.entries(filter)
      .filter(([, v]) => v !== undefined && v !== "" && v !== "all")
      .map(([k, v]) => [k, String(v)]),
  ).toString();
  return useQuery({
    queryKey: qk.clinicRes(clinicId, "audit", filter),
    queryFn: () =>
      api<{ total: number; page: number; pageSize: number; entries: AuditEntry[] }>(
        `/api/clinics/${clinicId}/audit${qs ? `?${qs}` : ""}`,
      ),
    enabled: !!clinicId && enabled,
    staleTime: 15_000,
  });
}

// ---------- Support Tickets ----------

export function useTickets() {
  const clinicId = useClinicId();
  return useQuery({
    queryKey: qk.clinicRes(clinicId, "tickets"),
    queryFn: () => api<Ticket[]>(`/api/clinics/${clinicId}/tickets`),
    enabled: !!clinicId,
    staleTime: 15_000,
  });
}

export function clinicPath(clinicId: string | undefined, suffix: string) {
  return `/api/clinics/${clinicId}${suffix}`;
}
