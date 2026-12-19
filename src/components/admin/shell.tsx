"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  BookOpen,
  Building2,
  CreditCard,
  Flag,
  FolderTree,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Mail,
  Menu,
  ScrollText,
  Settings,
  Shield,
  ShieldAlert,
  UserCog,
  Users,
} from "lucide-react";
import { ROLE_LABELS } from "@/types";
import type { PlatformPermission } from "@/lib/permissions";
import { useMe, usePlatformCan, useApiMutation, qk } from "@/lib/api/session";
import { api } from "@/lib/api/client";
import { useAdminOverview, useAdminTickets } from "@/lib/api/admin";
import { cn } from "@/lib/utils";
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

/**
 * Exact 13 sidebar tabs for the Super Admin Panel.
 * Items the active role lacks permission for are hidden in navigation; direct visits also return NoAccess/403.
 */
const NAV: { href: string; label: string; icon: React.ComponentType<{ className?: string }>; perm: PlatformPermission }[] = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard, perm: "clinics:read" },
  { href: "/admin/clinics", label: "Clinics", icon: Building2, perm: "clinics:read" },
  { href: "/admin/groups", label: "Groups", icon: FolderTree, perm: "groups:write" },
  { href: "/admin/billing", label: "Plans & Billing", icon: CreditCard, perm: "billing:read" },
  { href: "/admin/features", label: "Feature flags", icon: Flag, perm: "flags:write" },
  { href: "/admin/users", label: "Platform users", icon: Users, perm: "users:read" },
  { href: "/admin/libraries", label: "Libraries", icon: BookOpen, perm: "libraries:write" },
  { href: "/admin/messaging", label: "Messaging", icon: Mail, perm: "messaging:write" },
  { href: "/admin/support", label: "Support desk", icon: LifeBuoy, perm: "support:read" },
  { href: "/admin/analytics", label: "Platform analytics", icon: BarChart3, perm: "analytics:read" },
  { href: "/admin/impersonation", label: "Impersonation", icon: UserCog, perm: "impersonate:use" },
  { href: "/admin/audit", label: "Audit log", icon: ScrollText, perm: "audit:read" },
  { href: "/admin/system", label: "System", icon: Settings, perm: "system:read" },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const meQ = useMe();
  const can = usePlatformCan();
  const [mobileOpen, setMobileOpen] = useState(false);

  const me = meQ.data;
  const user = me?.user;
  const platformRole = me?.platformRole;

  const ticketsQ = useAdminTickets({ status: "open" });
  const overviewQ = useAdminOverview();
  const openTickets = ticketsQ.data?.total ?? overviewQ.data?.openTickets ?? 0;
  const maintenance = overviewQ.data?.maintenanceMode ?? false;

  const endImpersonation = useApiMutation(() => api("/api/admin/impersonation", { method: "DELETE" }), {
    invalidate: [qk.me, qk.admin("impersonation"), qk.admin("audit")],
    success: "Exited clinic impersonation session",
  });

  if (meQ.isLoading) {
    return (
      <div className="mx-auto max-w-2xl py-16">
        <LoadingState label="Loading platform session..." />
      </div>
    );
  }

  if (!user || !platformRole) {
    return (
      <div className="mx-auto max-w-md py-16">
        <NoAccess title="Platform access only" body="Sign in with a Kivi Health platform team account to continue." />
      </div>
    );
  }

  if (me?.needsTwoFactorSetup) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-6 py-20 text-center">
        <ShieldAlert className="h-8 w-8 text-amber-600" aria-hidden />
        <h1 className="text-xl font-semibold">Two-factor authentication required</h1>
        <p className="text-sm text-muted-foreground">Complete 2FA setup on the sign-in screen before opening the admin workspace.</p>
        <Button asChild>
          <Link href="/admin/login?setup=2fa">Finish 2FA setup</Link>
        </Button>
      </div>
    );
  }

  const nav = (
    <div className="flex h-full flex-col gap-2 text-slate-100">
      <Link href="/admin" className="flex items-center gap-2.5 px-3 py-3 text-base font-semibold tracking-tight text-white">
        <span className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-600 text-xs font-bold text-white">KH</span>
        <span>Kivi Admin</span>
      </Link>
      <nav aria-label="Platform navigation" className="flex-1 space-y-0.5 overflow-y-auto px-1">
        {NAV.filter((n) => can(n.perm)).map((n) => {
          const active = n.href === "/admin" ? path === "/admin" : path.startsWith(n.href);
          return (
            <Link
              key={n.href}
              href={n.href}
              onClick={() => setMobileOpen(false)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm text-slate-300 transition-colors hover:bg-white/10 hover:text-white",
                active && "bg-white/15 font-medium text-white",
              )}
            >
              <n.icon className="h-4 w-4 shrink-0" aria-hidden />
              <span className="flex-1 truncate">{n.label}</span>
              {n.href === "/admin/support" && openTickets > 0 && (
                <Badge variant="danger" className="ml-auto text-[10px]">
                  {openTickets}
                </Badge>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto border-t border-white/10 px-3 pt-3 pb-2 text-xs text-slate-400">
        <p className="font-medium text-slate-300">Kivi Health Platform</p>
        <p className="mt-0.5">{ROLE_LABELS[platformRole]}</p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F7F6F2] text-[#1A2B2A]">
      <ReauthHost />
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 bg-[#0B2E2B] p-3 lg:block">{nav}</aside>
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-72 border-r-0 bg-[#0B2E2B] p-3">
          <SheetTitle className="sr-only">Platform navigation</SheetTitle>
          {nav}
        </SheetContent>
      </Sheet>
      <div className="min-w-0 flex-1">
        {me.impersonation && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-red-700 px-4 py-2 text-sm font-medium text-white">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden />
              <span>Impersonation active for clinic {me.impersonation.clinicId} (Billing, password & 2FA changes are locked)</span>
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
        {maintenance && (
          <div className="bg-amber-100 px-4 py-1.5 text-center text-sm font-medium text-amber-950">
            Maintenance mode is enabled across the platform.
          </div>
        )}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-[#E2E5E1] bg-white/95 px-3 backdrop-blur sm:px-6">
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation" onClick={() => setMobileOpen(true)}>
            <Menu className="h-5 w-5" />
          </Button>
          <Badge variant={platformRole === "super_admin" ? "default" : "info"}>{ROLE_LABELS[platformRole]}</Badge>
          {user.isDemo && (
            <Badge variant="warning" className="text-[11px] font-medium">
              Demo data
            </Badge>
          )}
          {maintenance && <Badge variant="warning">Maintenance</Badge>}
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
                  <Link href="/admin/account" className="cursor-pointer">
                    <UserCog className="mr-2 h-4 w-4" aria-hidden />
                    Account settings
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="cursor-pointer text-destructive focus:text-destructive"
                  onClick={async () => {
                    qc.clear();
                    await signOut({ redirectTo: "/admin/login" });
                    router.push("/admin/login");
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
  );
}

/** Page-level platform guard matching server RBAC; shows clean message instead of broken controls. */
export function RequirePlatformPermission({ perm, children }: { perm: PlatformPermission; children: React.ReactNode }) {
  const meQ = useMe();
  const can = usePlatformCan();
  if (meQ.isLoading) return <LoadingState label="Checking permissions..." />;
  if (!can(perm)) {
    return <NoAccess title="Access denied" body="Your platform role does not have permission for this section." />;
  }
  return <>{children}</>;
}

/** Use inside admin pages: renders a read-only notice when the role lacks an edit permission. */
export function ReadOnlyBanner({ perm, message }: { perm: PlatformPermission; message?: string }) {
  const can = usePlatformCan();
  if (can(perm)) return null;
  return (
    <div className="mb-4 rounded-md border border-slate-300 bg-slate-100 px-3 py-2 text-sm text-slate-700">
      {message ?? "Read-only mode: your platform role cannot modify items in this section."}
    </div>
  );
}
