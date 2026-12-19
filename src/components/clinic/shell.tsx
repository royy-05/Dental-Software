"use client";

import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  Building2,
  CalendarDays,
  ChevronsUpDown,
  ClipboardList,
  Clock,
  Globe,
  Home,
  LifeBuoy,
  LogOut,
  Mail,
  MapPin,
  Menu,
  Settings,
  Shield,
  ShieldAlert,
  Stethoscope,
  UserCog,
  Users,
  Wallet,
} from "lucide-react";
import type { Role } from "@/types";
import { ROLE_LABELS } from "@/types";
import { can, type Permission } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api/client";
import { qk, useAccessibleClinics, useApiMutation, useMe } from "@/lib/api/session";
import { useUi } from "@/store/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { LoadingState } from "@/components/shared/states";
import { NoAccess } from "@/components/shared/guards";
import { ReauthHost } from "@/components/shared/reauth-dialog";
import { IdleTimeout } from "@/components/shared/idle-timeout";

export interface ClinicShellInfo {
  clinicId: string;
  slug: string;
  clinicName: string;
  role: Role;
  isDemo?: boolean;
}

const ClinicContext = createContext<ClinicShellInfo | null>(null);

export function useClinicContext() {
  const ctx = useContext(ClinicContext);
  const params = useParams<{ slug?: string }>();
  return {
    clinicId: ctx?.clinicId,
    slug: ctx?.slug ?? params?.slug ?? "",
    clinicName: ctx?.clinicName ?? "Clinic",
    role: ctx?.role,
  };
}

export interface ClinicNavItem {
  segment: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  perm: Permission;
}

export const CLINIC_NAV: ClinicNavItem[] = [
  { segment: "", label: "Overview", icon: Home, perm: "clinic:home" },
  { segment: "/appointments", label: "Appointments", icon: CalendarDays, perm: "appointments:view" },
  { segment: "/patients", label: "Patients", icon: Users, perm: "patients:view" },
  { segment: "/providers", label: "Providers", icon: Stethoscope, perm: "providers:manage" },
  { segment: "/schedule", label: "Schedule", icon: Clock, perm: "schedule:manage" },
  { segment: "/reasons", label: "Visit reasons", icon: ClipboardList, perm: "reasons:manage" },
  { segment: "/locations", label: "Locations", icon: MapPin, perm: "locations:manage" },
  { segment: "/insurances", label: "Insurances", icon: Wallet, perm: "insurances:manage" },
  { segment: "/widget", label: "Booking widget", icon: Globe, perm: "settings:manage" },
  { segment: "/templates", label: "Templates", icon: Mail, perm: "templates:manage" },
  { segment: "/analytics", label: "Analytics", icon: BarChart3, perm: "reports:view" },
  { segment: "/team", label: "Team", icon: UserCog, perm: "users:manage" },
  { segment: "/settings", label: "Settings", icon: Settings, perm: "settings:manage" },
  { segment: "/support", label: "Support", icon: LifeBuoy, perm: "support:raise" },
];

export function ClinicShell({
  clinic,
  testMode = false,
  children,
}: {
  clinic: ClinicShellInfo;
  testMode?: boolean;
  children: React.ReactNode;
}) {
  const path = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const meQ = useMe();
  const accessibleClinics = useAccessibleClinics();
  const setStoredClinicId = useUi((s) => s.setClinicId);
  const storedClinicId = useUi((s) => s.clinicId);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (clinic.clinicId && storedClinicId !== clinic.clinicId) {
      setStoredClinicId(clinic.clinicId);
    }
  }, [clinic.clinicId, storedClinicId, setStoredClinicId]);

  const endImpersonation = useApiMutation(() => api("/api/admin/impersonation", { method: "DELETE" }), {
    invalidate: [qk.me, qk.admin("impersonation"), qk.admin("audit")],
    success: "Exited clinic impersonation session",
    onSuccess: () => router.push("/admin/impersonation"),
  });

  if (meQ.isLoading) {
    return (
      <div className="mx-auto max-w-2xl py-16">
        <LoadingState label="Loading clinic workspace..." />
      </div>
    );
  }

  const me = meQ.data;
  const user = me?.user;

  if (!user) {
    return (
      <div className="mx-auto max-w-md py-16">
        <NoAccess title="Clinic access requires sign-in" body="Sign in on the clinic portal to continue." />
      </div>
    );
  }

  if (me?.needsTwoFactorSetup) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-6 py-20 text-center">
        <ShieldAlert className="h-8 w-8 text-amber-600" aria-hidden />
        <h1 className="text-xl font-semibold">Two-factor authentication required</h1>
        <p className="text-sm text-muted-foreground">Complete 2FA setup on the clinic sign-in page before opening the dashboard.</p>
        <Button asChild>
          <Link href="/clinic/login?setup=2fa">Finish 2FA setup</Link>
        </Button>
      </div>
    );
  }

  const basePath = `/clinic/${clinic.slug}`;
  const activeRole = me?.impersonation ? clinic.role : me?.clinics.find((c) => c.id === clinic.clinicId)?.role ?? clinic.role;

  const navContent = (
    <div className="flex h-full flex-col gap-2 text-slate-100">
      <div className="px-2 py-2">
        <Link href={basePath} className="flex items-center gap-2.5 px-1 py-1 text-base font-semibold tracking-tight text-white">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-emerald-600 text-xs font-bold text-white">KH</span>
          <span className="truncate">{clinic.clinicName}</span>
        </Link>
        {accessibleClinics.length > 1 && !me.impersonation && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="mt-2 w-full justify-between bg-white/10 text-xs text-slate-200 hover:bg-white/15 hover:text-white"
              >
                <span className="truncate">Switch clinic</span>
                <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-80" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              <DropdownMenuLabel>Your clinics</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {accessibleClinics.map((c) => (
                <DropdownMenuItem
                  key={c.id}
                  onClick={() => {
                    setMobileOpen(false);
                    setStoredClinicId(c.id);
                    router.push(`/clinic/${c.slug}`);
                  }}
                  className={cn("cursor-pointer justify-between", c.id === clinic.clinicId && "font-semibold")}
                >
                  <span className="truncate">{c.name}</span>
                  <span className="text-[11px] text-muted-foreground">{ROLE_LABELS[c.role]}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <nav aria-label="Clinic navigation" className="flex-1 space-y-0.5 overflow-y-auto px-1">
        {CLINIC_NAV.filter((n) => can(activeRole, n.perm)).map((n) => {
          const href = `${basePath}${n.segment}`;
          const active = n.segment === "" ? path === basePath : path === href || path.startsWith(`${href}/`);
          return (
            <Link
              key={n.segment || "overview"}
              href={href}
              onClick={() => setMobileOpen(false)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm text-slate-300 transition-colors hover:bg-white/10 hover:text-white",
                active && "bg-white/15 font-medium text-white",
              )}
            >
              <n.icon className="h-4 w-4 shrink-0" aria-hidden />
              <span className="flex-1 truncate">{n.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto border-t border-white/10 px-3 pt-3 pb-2 text-xs text-slate-400">
        <p className="font-medium text-slate-300">Kivi Health Clinic</p>
        <p className="mt-0.5">{ROLE_LABELS[activeRole]}</p>
      </div>
    </div>
  );

  return (
    <ClinicContext.Provider value={{ ...clinic, role: activeRole }}>
      <div className="flex min-h-screen bg-[#F7F6F2] text-[#1A2B2A]">
        <IdleTimeout testMode={testMode} />
        <ReauthHost />
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 bg-[#0B2E2B] p-3 lg:block">{navContent}</aside>
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent side="left" className="w-72 border-r-0 bg-[#0B2E2B] p-3">
            <SheetTitle className="sr-only">Clinic navigation</SheetTitle>
            {navContent}
          </SheetContent>
        </Sheet>
        <div className="min-w-0 flex-1">
          {me.impersonation && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-red-700 px-4 py-2 text-sm font-medium text-white">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden />
                <span>
                  Read-only impersonation session: viewing {me.impersonation.clinicName || clinic.clinicName} (Reason: {me.impersonation.reason})
                </span>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => endImpersonation.mutate()}
                disabled={endImpersonation.isPending}
              >
                Exit impersonation
              </Button>
            </div>
          )}

          <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-[#E2E5E1] bg-white/95 px-3 backdrop-blur sm:px-6">
            <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation" onClick={() => setMobileOpen(true)}>
              <Menu className="h-5 w-5" />
            </Button>
            <div className="flex items-center gap-2 min-w-0">
              <Building2 className="h-4 w-4 shrink-0 text-[#0D4F4B] hidden sm:inline" aria-hidden />
              <span className="truncate text-sm font-semibold text-[#1A2B2A]">{clinic.clinicName}</span>
              <Badge variant={activeRole === "clinic_owner" ? "default" : "info"} className="hidden sm:inline-flex">
                {ROLE_LABELS[activeRole]}
              </Badge>
              {(user.isDemo || clinic.isDemo) && (
                <Badge variant="warning" className="text-[11px] font-medium">
                  Demo data
                </Badge>
              )}
            </div>

            <div className="ml-auto flex items-center gap-2">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="gap-2 border-[#E2E5E1]">
                    <Shield className="h-3.5 w-3.5 text-[#0D4F4B]" aria-hidden />
                    <span className="max-w-[140px] truncate">{user.name}</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel className="font-normal">
                    <div className="text-sm font-medium">{user.name}</div>
                    <div className="truncate text-xs text-muted-foreground">{user.email}</div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href={`${basePath}/account`} className="cursor-pointer">
                      <UserCog className="mr-2 h-4 w-4" aria-hidden />
                      Account
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="cursor-pointer text-destructive focus:text-destructive"
                    onClick={async () => {
                      qc.clear();
                      await signOut({ redirectTo: "/clinic/login" });
                      router.push("/clinic/login");
                    }}
                  >
                    <LogOut className="mr-2 h-4 w-4" aria-hidden />
                    Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>

          <main id="main" className="mx-auto w-full max-w-7xl p-4 sm:p-6">
            {children}
          </main>
        </div>
      </div>
    </ClinicContext.Provider>
  );
}
