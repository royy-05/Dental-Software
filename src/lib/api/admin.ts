"use client";

/** Super admin panel data hooks (TanStack Query over /api/admin/...). */
import { useQuery } from "@tanstack/react-query";
import type { AuditEntry, Clinic, ClinicGroup, Invoice, Plan } from "@/types";
import type { PlatformPermission } from "@/lib/permissions";
import { api } from "./client";
import { qk } from "./session";

export interface AdminOverviewData {
  clinicsByStatus: { total: number; active: number; trial: number; paused: number; suspended: number; deleted: number };
  platformUsers: number;
  pendingInvites: number;
  queuedEmails: number;
  failedEmailsLast24h: number;
  openTickets: number;
  maintenanceMode: boolean;
  setupChecklist: {
    smtpConfigured: boolean;
    twoFactorEnabled: boolean;
    firstClinicRegistered: boolean;
  };
  recentAudit: AuditEntry[];
}

export interface AdminClinicListItem extends Clinic {
  planName: string;
  groupName: string | null;
  owner: { id: string; name: string; email: string } | null;
  pendingInvite: { id: string; email: string; name: string; expiresAt: string; expired: boolean } | null;
}

export interface AdminClinicListResponse {
  items: AdminClinicListItem[];
  total: number;
  page: number;
  limit: number;
}

export interface AdminClinicDetail {
  clinic: Clinic;
  plan: Plan;
  users: { id: string; name: string; email: string; role: string; active: boolean; twoFactor: boolean; lastLoginAt: string | null }[];
  pendingInvites: { id: string; email: string; name: string; role: string; invitedByName: string; expiresAt: string; createdAt: string; expired: boolean }[];
  audit: AuditEntry[];
  counts: { appointments: number; providers: number; reasons: number };
}

export interface AdminGroupItem extends ClinicGroup {
  contactEmail: string;
  contactPhone: string;
  createdAt: string;
  clinics: { id: string; name: string; slug: string; status: string }[];
}

export interface AdminInvoiceItem extends Invoice {
  isOverdue: boolean;
  clinicName: string;
  clinicSlug: string;
}

export interface AdminInvoicesResponse {
  items: AdminInvoiceItem[];
  total: number;
  page: number;
  limit: number;
}

export interface AdminFlagItem {
  key: string;
  label: string;
  description: string;
  stage: "active" | "later_phase";
  defaultEnabled: boolean;
  enabled: boolean;
  updatedAt?: string;
  updatedByName: string;
  overrides: {
    clinicId: string;
    clinicName: string;
    clinicSlug: string;
    enabled: boolean;
    updatedAt: string;
    updatedByName: string;
  }[];
}

export interface AdminFlagsResponse {
  flags: AdminFlagItem[];
  clinics: { id: string; name: string; slug: string }[];
}

export interface AdminPlatformUserItem {
  id: string;
  name: string;
  email: string;
  platformRole: "super_admin" | "support_agent" | "billing_admin";
  active: boolean;
  twoFactor: boolean;
  forceTwoFactor: boolean;
  failedLogins: number;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AdminInviteItem {
  id: string;
  email: string;
  name: string;
  role: string;
  invitedByName: string;
  expiresAt: string;
  createdAt: string;
  expired: boolean;
}

export interface AdminUsersResponse {
  users: AdminPlatformUserItem[];
  invites: AdminInviteItem[];
  matrix: {
    roles: ("super_admin" | "support_agent" | "billing_admin")[];
    permissions: { perm: PlatformPermission; group: string; description: string }[];
    grants: Record<"super_admin" | "support_agent" | "billing_admin", PlatformPermission[]>;
  };
}

export interface AdminLibraryReason {
  id: string;
  name: string;
  description: string;
  category: string;
  duration: number;
  patientType: "new" | "existing" | "both";
  specialty: string;
  archived: boolean;
  createdAt: string;
}

export interface AdminLibraryCarrier {
  id: string;
  name: string;
  category: string;
  archived: boolean;
  createdAt: string;
}

export interface AdminLibraryTemplate {
  id: string;
  name: string;
  event: string;
  category: string;
  subject: string;
  body: string;
  enabled: boolean;
  archived: boolean;
}

export interface SmtpStatusInfo {
  configured: boolean;
  driver: "smtp" | "console";
  host?: string;
  port: number;
  secure: boolean;
  from: string;
  userSet: boolean;
}

export interface AdminEmailLogItem {
  id: string;
  to: string;
  templateKey: string;
  subject: string;
  status: string;
  provider?: string | null;
  error?: string | null;
  attempts: number;
  createdAt: string;
  sentAt: string | null;
}

export interface AdminMessagingResponse {
  smtp: SmtpStatusInfo;
  templates: AdminLibraryTemplate[];
  logs: { items: AdminEmailLogItem[]; total: number; page: number; limit: number };
}

export interface AdminTicketMessage {
  id: string;
  at: string;
  authorName: string;
  authorRole: string;
  body: string;
  internal: boolean;
  emailedTo?: string;
}

export interface AdminTicketItem {
  id: string;
  clinicId: string;
  clinicName: string;
  clinicSlug: string;
  clinicEmail: string;
  subject: string;
  category: string;
  priority: "low" | "normal" | "high" | "urgent";
  status: "open" | "pending" | "resolved" | "closed";
  createdAt: string;
  createdBy: string;
  assigneeId?: string;
  assigneeName?: string;
  firstResponseAt?: string;
  messages: AdminTicketMessage[];
}

export interface AdminTicketsResponse {
  items: AdminTicketItem[];
  total: number;
  page: number;
  limit: number;
  clinics: { id: string; name: string; slug: string; email: string }[];
  agents: { id: string; name: string; platformRole: string }[];
}

export interface AdminAnalyticsResponse {
  from: string;
  to: string;
  summary: {
    activeClinics: number;
    totalClinics: number;
    platformUsers: number;
    emailsSentInRange: number;
    emailsFailedInRange: number;
    emailsQueuedInRange: number;
    bookingsInRange: number;
  };
  series: {
    day: string;
    clinicsCreated: number;
    clinicsTotal: number;
    usersCreated: number;
    usersTotal: number;
    emailsSent: number;
    emailsFailed: number;
  }[];
  bookings: {
    available: boolean;
    totalBookings: number;
    completed: number;
    cancelled: number;
    noShows: number;
    note?: string;
  };
}

export interface AdminImpersonationResponse {
  clinicPanelEnabled: boolean;
  ttlMinutes: number;
  active: { clinicId: string; clinicName: string; reason: string; startedAt: string; expiresAt: string } | null;
  clinics: { id: string; name: string; slug: string; status: string; country: string; timeZone: string }[];
}

export interface AdminAuditResponse {
  items: AuditEntry[];
  total: number;
  page: number;
  limit: number;
}

export interface AdminSystemResponse {
  smtp: SmtpStatusInfo;
  queue: { pending: number; active: number; failed: number; available: boolean };
  emailQueue: { queued: number; sent: number; failed: number };
  jobs: { jobName: string; schedule: string; description: string; lastRunAt: string | null; lastStatus: string; lastResult: string }[];
  retention: { purgeDelayDays: number; clinicsDueForPurge: number; defaultRetentionDays: number };
  settings: {
    branding?: { platformName?: string; poweredByText?: string };
    maintenanceMode?: boolean;
    sessionIdleMinutes?: number;
    supportEmail?: string;
    defaultTimeZone?: string;
    dataRetentionDays?: number;
  };
  environment: { nodeEnv: string; appVersion: string; backupNote: string };
}

export interface AccountInfoResponse {
  user: { id: string; name: string; email: string; platformRole: string | null; twoFactor: boolean; lastLoginAt: string | null };
  recoveryCodesRemaining: number;
  sessions: { id: string; ip: string; userAgent: string; createdAt: string; lastSeenAt: string; expiresAt: string; current: boolean }[];
}

function buildQs(params: Record<string, string | number | undefined>) {
  const entries = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== "")
    .map(([k, v]) => [k, String(v)]);
  const s = new URLSearchParams(entries).toString();
  return s ? `?${s}` : "";
}

const q = <T,>(key: unknown[], path: string, opts: { staleTime?: number; enabled?: boolean } = {}) => ({
  queryKey: qk.admin(...key),
  queryFn: () => api<T>(path),
  staleTime: opts.staleTime ?? 15_000,
  enabled: opts.enabled,
});

export const useAdminOverview = () => useQuery(q<AdminOverviewData>(["overview"], "/api/admin/overview"));

export const useAdminClinics = (filter: { q?: string; status?: string; planId?: string; groupId?: string; includeDeleted?: string; page?: number } = {}) =>
  useQuery(q<AdminClinicListResponse>(["clinics", filter], `/api/admin/clinics${buildQs(filter)}`));

export const useAdminClinic = (id: string | undefined) =>
  useQuery(q<AdminClinicDetail>(["clinic", id], `/api/admin/clinics/${id}`, { enabled: !!id }));

export const useAdminGroups = () => useQuery(q<AdminGroupItem[]>(["groups"], "/api/admin/groups"));

export const useAdminPlans = () => useQuery(q<Plan[]>(["plans"], "/api/admin/plans", { staleTime: 30_000 }));

export const useAdminInvoices = (filter: { status?: string; clinicId?: string; page?: number } = {}) =>
  useQuery(q<AdminInvoicesResponse>(["invoices", filter], `/api/admin/invoices${buildQs(filter)}`));

export const useAdminFlags = () => useQuery(q<AdminFlagsResponse>(["flags"], "/api/admin/flags"));

export const useAdminUsers = () => useQuery(q<AdminUsersResponse>(["users"], "/api/admin/users"));

export const useAdminLibraryReasons = (filter: { category?: string; includeArchived?: string } = {}) =>
  useQuery(q<{ items: AdminLibraryReason[] }>(["lib-reasons", filter], `/api/admin/libraries/reasons${buildQs(filter)}`));

export const useAdminLibraryCarriers = (filter: { category?: string; includeArchived?: string } = {}) =>
  useQuery(q<{ items: AdminLibraryCarrier[] }>(["lib-carriers", filter], `/api/admin/libraries/carriers${buildQs(filter)}`));

export const useAdminLibraryTemplates = (filter: { category?: string; includeArchived?: string } = {}) =>
  useQuery(q<{ items: AdminLibraryTemplate[] }>(["lib-templates", filter], `/api/admin/libraries/templates${buildQs(filter)}`));

export const useAdminMessaging = (filter: { status?: string; q?: string; page?: number } = {}) =>
  useQuery(q<AdminMessagingResponse>(["messaging", filter], `/api/admin/messaging${buildQs(filter)}`));

export const useAdminTickets = (filter: { status?: string; priority?: string; clinicId?: string; q?: string; page?: number } = {}) =>
  useQuery(q<AdminTicketsResponse>(["tickets", filter], `/api/admin/tickets${buildQs(filter)}`));

export const useAdminAnalytics = (filter: { from?: string; to?: string; days?: number } = {}) =>
  useQuery(q<AdminAnalyticsResponse>(["analytics", filter], `/api/admin/analytics${buildQs(filter)}`));

export const useAdminImpersonation = () =>
  useQuery(q<AdminImpersonationResponse>(["impersonation"], "/api/admin/impersonation"));

export const useAdminAudit = (filter: { user?: string; action?: string; target?: string; category?: string; ip?: string; from?: string; to?: string; q?: string; page?: number } = {}) =>
  useQuery(q<AdminAuditResponse>(["audit", filter], `/api/admin/audit${buildQs(filter)}`));

export const useAdminSystem = () => useQuery(q<AdminSystemResponse>(["system"], "/api/admin/system"));

export const useAccountInfo = () =>
  useQuery({ queryKey: ["account"], queryFn: () => api<AccountInfoResponse>("/api/account"), staleTime: 15_000 });
