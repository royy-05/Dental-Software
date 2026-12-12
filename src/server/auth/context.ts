import type { PlatformRole, Role } from "@/types";
import { can, impersonationRole, isPlatformRole, type Permission } from "@/lib/permissions";
import { prisma, withPlatform } from "../db";
import { audit, type Actor } from "../audit";
import { isTestMode } from "@/lib/env";
import { IDLE_TIMEOUT_MS, SESSION_MAX_AGE_SEC, TEST_MODE_IDLE_TIMEOUT_MS } from "./session-constants";

export { IDLE_TIMEOUT_MS, SESSION_MAX_AGE_SEC };

const IMPERSONATION_TIMEOUT_MS = 30 * 60 * 1000;

export interface AuthContext {
  sessionId: string;
  userId: string;
  name: string;
  email: string;
  platformRole: PlatformRole | null;
  memberships: { clinicId: string; role: Role }[];
  impersonation: { clinicId: string; clinicSlug: string; clinicName: string; reason: string; startedAt: string } | null;
  twoFactor: boolean;
  needsTwoFactorSetup: boolean;
  lastReauthAt: number;
  ip: string;
  userAgent: string;
}

export function actorOf(ctx: AuthContext): Actor {
  return {
    id: ctx.userId,
    name: ctx.name,
    role: ctx.platformRole ?? primaryClinicRole(ctx),
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  };
}

function primaryClinicRole(ctx: AuthContext): Role {
  const rank: Record<string, number> = { clinic_owner: 3, clinic_manager: 2, front_desk: 1 };
  return [...ctx.memberships].sort((a, b) => (rank[b.role] ?? 0) - (rank[a.role] ?? 0))[0]?.role ?? "front_desk";
}

export function clinicRole(ctx: AuthContext, clinicId: string): Role | null {
  if (ctx.impersonation) {
    return ctx.impersonation.clinicId === clinicId && ctx.platformRole ? impersonationRole(ctx.platformRole) : null;
  }
  if (ctx.platformRole === "super_admin") return "super_admin";
  if (ctx.platformRole === "support_agent" || ctx.platformRole === "billing_admin") return null;
  return ctx.memberships.find((m) => m.clinicId === clinicId)?.role ?? null;
}

export function platformCan(ctx: AuthContext, perm: Permission): boolean {
  return !!ctx.platformRole && can(ctx.platformRole, perm);
}

export async function loadSession(sessionId: string, opts: { ip: string; userAgent?: string; touch: boolean }): Promise<AuthContext | null> {
  const s = await prisma.authSession.findUnique({ where: { id: sessionId }, include: { user: true } });
  if (!s || s.revokedAt) return null;

  const platformSetting = await withPlatform((tx) => tx.platformSetting.findUnique({ where: { id: "platform" } })).catch(() => null);
  const idleMin = Number((platformSetting?.value as { sessionIdleMinutes?: number } | null)?.sessionIdleMinutes ?? 30);
  const idleMs = isTestMode() ? TEST_MODE_IDLE_TIMEOUT_MS : Math.max(5, Math.min(120, idleMin)) * 60_000;

  const now = Date.now();
  if (s.expiresAt.getTime() <= now || now - s.lastSeenAt.getTime() > idleMs || !s.user.active) {
    await prisma.authSession.update({ where: { id: s.id }, data: { revokedAt: new Date() } });
    return null;
  }
  if (opts.touch && now - s.lastSeenAt.getTime() > 30_000) {
    await prisma.authSession.update({ where: { id: s.id }, data: { lastSeenAt: new Date() } });
  }

  let platformRole: PlatformRole | null = isPlatformRole(s.user.platformRole) ? s.user.platformRole : null;
  let impersonation: AuthContext["impersonation"] = null;

  if (s.impersonationClinic && platformRole) {
    const started = s.impersonationAt ?? s.createdAt;
    if (now - started.getTime() > IMPERSONATION_TIMEOUT_MS) {
      await prisma.authSession.update({
        where: { id: s.id },
        data: { impersonationClinic: null, impersonationReason: null, impersonationAt: null },
      });
      await withPlatform((tx) =>
        audit(
          tx,
          { id: s.user.id, name: s.user.name, role: platformRole as Role, ip: opts.ip, userAgent: opts.userAgent },
          { action: "Impersonation timed out after 30 minutes", category: "impersonation", target: s.impersonationClinic ?? "", clinicId: s.impersonationClinic },
        ),
      ).catch(() => undefined);
    } else {
      const c = await withPlatform((tx) => tx.clinic.findUnique({ where: { id: s.impersonationClinic! }, select: { name: true, slug: true } })).catch(() => null);
      impersonation = {
        clinicId: s.impersonationClinic,
        clinicSlug: c?.slug ?? "",
        clinicName: c?.name ?? s.impersonationClinic,
        reason: s.impersonationReason ?? "",
        startedAt: started.toISOString(),
      };
    }
  }

  // If the user's platformRole is missing, ensure it stays null cleanly
  if (!isPlatformRole(s.user.platformRole)) platformRole = null;

  const memberships = await withPlatform((tx) =>
    tx.membership.findMany({
      where: { userId: s.userId, status: "active", clinic: { deletedAt: null, status: { not: "suspended" } } },
      select: { clinicId: true, role: true },
    }),
  );

  if (!platformRole && memberships.length === 0) {
    await prisma.authSession.update({ where: { id: s.id }, data: { revokedAt: new Date() } });
    return null;
  }

  return {
    sessionId: s.id,
    userId: s.userId,
    name: s.user.name,
    email: s.user.email,
    platformRole,
    memberships: memberships.map((m) => ({ clinicId: m.clinicId, role: m.role as Role })),
    impersonation,
    twoFactor: s.user.twoFactor,
    needsTwoFactorSetup: isTestMode() ? false : (!!platformRole || memberships.length > 0) && !s.user.twoFactor,
    lastReauthAt: (s.lastReauthAt ?? s.createdAt).getTime(),
    ip: opts.ip,
    userAgent: opts.userAgent ?? s.userAgent ?? "",
  };
}
