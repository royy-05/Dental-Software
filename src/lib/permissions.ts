import type { Clinic, FeatureKey, Plan, PlatformRole, Role } from "@/types";

export type PlatformPermission =
  | "clinics:read"
  | "clinics:write"
  | "clinics:delete"
  | "groups:write"
  | "billing:read"
  | "billing:write"
  | "flags:write"
  | "users:read"
  | "users:write"
  | "libraries:write"
  | "messaging:write"
  | "support:read"
  | "support:write"
  | "analytics:read"
  | "impersonate:use"
  | "audit:read"
  | "system:read"
  | "system:write";

export type ClinicPermission =
  | "clinic:home"
  | "appointments:view"
  | "appointments:manage"
  | "appointments:export"
  | "patients:view"
  | "patients:edit"
  | "patients:export"
  | "patients:delete"
  | "reasons:manage"
  | "providers:manage"
  | "schedule:manage"
  | "locations:manage"
  | "insurances:manage"
  | "templates:manage"
  | "reports:view"
  | "settings:manage"
  | "settings:slug"
  | "settings:delete_request"
  | "users:manage"
  | "users:remove_owner"
  | "billing:view"
  | "audit:read"
  | "support:raise";

export type Permission = PlatformPermission | ClinicPermission;

export const PLATFORM_PERMISSION_META: { perm: PlatformPermission; group: string; description: string }[] = [
  { perm: "clinics:read", group: "Clinics", description: "View registered clinics, clinic details and onboarding status" },
  { perm: "clinics:write", group: "Clinics", description: "Register, edit, suspend, reactivate, clone and import clinics" },
  { perm: "clinics:delete", group: "Clinics", description: "Soft delete and restore clinics (requires re-authentication)" },
  { perm: "groups:write", group: "Groups", description: "Create and edit multi-location clinic groups" },
  { perm: "billing:read", group: "Plans & Billing", description: "View plans, clinic subscriptions and manual billing records" },
  { perm: "billing:write", group: "Plans & Billing", description: "Create/edit plans and record or update invoices (requires re-authentication)" },
  { perm: "flags:write", group: "Feature flags", description: "Toggle platform defaults and clinic feature flag overrides" },
  { perm: "users:read", group: "Platform users", description: "View platform users, active sessions, locks and 2FA status" },
  { perm: "users:write", group: "Platform users", description: "Invite, change roles, unlock, deactivate and reset 2FA" },
  { perm: "libraries:write", group: "Libraries", description: "Manage global libraries of visit reasons, insurances and templates" },
  { perm: "messaging:write", group: "Messaging", description: "Edit global email templates and retry failed emails" },
  { perm: "support:read", group: "Support desk", description: "View clinic support tickets and thread history" },
  { perm: "support:write", group: "Support desk", description: "Create tickets, assign agents, post internal notes and email replies" },
  { perm: "analytics:read", group: "Analytics", description: "View platform analytics and export CSV reports" },
  { perm: "impersonate:use", group: "Impersonation", description: "Start and end audited clinic impersonation sessions" },
  { perm: "audit:read", group: "Audit log", description: "Search, inspect diffs and export the append-only audit trail" },
  { perm: "system:read", group: "System", description: "View SMTP, job worker health, retention status and platform settings" },
  { perm: "system:write", group: "System", description: "Modify platform settings and send SMTP test emails (requires re-authentication)" },
];

export const PLATFORM_ALL: PlatformPermission[] = PLATFORM_PERMISSION_META.map((m) => m.perm);

const CLINIC_ALL: ClinicPermission[] = [
  "clinic:home",
  "appointments:view",
  "appointments:manage",
  "appointments:export",
  "patients:view",
  "patients:edit",
  "patients:export",
  "patients:delete",
  "reasons:manage",
  "providers:manage",
  "schedule:manage",
  "locations:manage",
  "insurances:manage",
  "templates:manage",
  "reports:view",
  "settings:manage",
  "settings:slug",
  "settings:delete_request",
  "users:manage",
  "users:remove_owner",
  "billing:view",
  "audit:read",
  "support:raise",
];

const MANAGER_EXCLUDED = new Set<ClinicPermission>([
  "billing:view",
  "users:remove_owner",
  "settings:slug",
  "settings:delete_request",
]);

export const PERMISSIONS: Record<Role, Permission[]> = {
  super_admin: [...PLATFORM_ALL, ...CLINIC_ALL],
  support_agent: [
    "clinics:read",
    "users:read",
    "support:read",
    "support:write",
    "analytics:read",
    "impersonate:use",
    "audit:read",
    "system:read",
  ],
  billing_admin: ["clinics:read", "billing:read", "billing:write", "analytics:read"],
  clinic_owner: CLINIC_ALL,
  clinic_manager: CLINIC_ALL.filter((p) => !MANAGER_EXCLUDED.has(p)),
  front_desk: ["clinic:home", "appointments:view", "appointments:manage", "patients:view", "patients:edit"],
};

export const PLATFORM_ROLES: PlatformRole[] = ["super_admin", "support_agent", "billing_admin"];

export function can(role: Role | undefined | null, perm: Permission): boolean {
  if (!role) return false;
  return PERMISSIONS[role].includes(perm);
}

export function isPlatformRole(role: string | undefined | null): role is PlatformRole {
  return role === "super_admin" || role === "support_agent" || role === "billing_admin";
}

export function impersonationRole(role: PlatformRole): Role {
  return role === "super_admin" ? "clinic_owner" : "clinic_manager";
}

export function featureEnabled(clinic: Clinic | undefined, plans: Plan[], key: FeatureKey): boolean {
  if (!clinic) return false;
  const override = clinic.featureOverrides[key];
  if (override !== undefined) return override;
  const plan = plans.find((p) => p.id === clinic.planId);
  return plan ? plan.limits.modules.includes(key) : false;
}
