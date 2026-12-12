import type { Role } from "@/types";
import { isTestMode } from "@/lib/env";
import { prisma, withPlatform } from "../db";
import { audit } from "../audit";
import { hit, LIMITS } from "../rate-limit";
import { dispatchEmailJobs, queuePlatformEmail, baseAppUrl } from "../messaging/templates";
import { burnPasswordCheck, verifyPassword } from "./password";
import { decrypt, sha256 } from "./crypto";
import { verifyTotp } from "./totp";
import { SESSION_MAX_AGE_SEC } from "./context";

export type LoginFailure = "invalid" | "2fa_required" | "2fa_invalid" | "locked" | "rate_limited" | "clinic_suspended";
export type LoginResult = { ok: true; sessionId: string; userId: string } | { ok: false; code: LoginFailure };

const LOCK_AFTER = 5;
const LOCK_MINUTES = 15;

export async function attemptLogin(input: {
  email: string;
  password: string;
  code?: string;
  portal?: "admin" | "clinic";
  ip: string;
  userAgent: string;
}): Promise<LoginResult> {
  const portal = input.portal ?? "admin";
  const email = input.email.trim().toLowerCase();
  const [perEmail, perIp] = await Promise.all([
    hit(`login:email:${email}`, LIMITS.loginPerEmail.limit, LIMITS.loginPerEmail.windowSec),
    hit(`login:ip:${input.ip}`, LIMITS.loginPerIp.limit, LIMITS.loginPerIp.windowSec),
  ]);
  if (!perEmail.ok || !perIp.ok) return { ok: false, code: "rate_limited" };

  const user = await prisma.user.findUnique({ where: { email } });
  const portalMismatch =
    !user ||
    (portal === "clinic" && Boolean(user.platformRole)) ||
    (portal === "admin" && !user.platformRole);

  if (!user || portalMismatch || !user.active || !user.passwordHash) {
    await burnPasswordCheck(input.password);
    await withPlatform(async (tx) => {
      await tx.loginAttempt.create({
        data: { userId: user?.id ?? null, email, ip: input.ip, userAgent: input.userAgent, success: false, reason: portalMismatch ? "wrong_portal" : "invalid_credentials" },
      });
    }).catch(() => undefined);
    return { ok: false, code: "invalid" };
  }
  const testMode = isTestMode();
  if (!testMode && user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    await withPlatform(async (tx) => {
      await tx.loginAttempt.create({
        data: { userId: user.id, email, ip: input.ip, userAgent: input.userAgent, success: false, reason: "locked" },
      });
    }).catch(() => undefined);
    return { ok: false, code: "locked" };
  }

  const recordFail = async (code: LoginFailure, reason: string) => {
    const failed = user.failedLogins + 1;
    const lockedUntil = !testMode && failed >= LOCK_AFTER ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null;
    await withPlatform(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { failedLogins: failed, lockedUntil } });
      await tx.loginAttempt.create({
        data: { userId: user.id, email, ip: input.ip, userAgent: input.userAgent, success: false, reason },
      });
      await audit(
        tx,
        { id: user.id, name: user.name, role: (user.platformRole as Role) ?? "front_desk", ip: input.ip, userAgent: input.userAgent },
        {
          action: lockedUntil ? "Account locked after repeated login failures" : "Login failed",
          category: "login",
          target: email,
          details: lockedUntil ? `Locked for ${LOCK_MINUTES} minutes (${reason})` : reason,
        },
      );
    });
    return { ok: false as const, code: lockedUntil ? ("locked" as const) : code };
  };

  if (!(await verifyPassword(user.passwordHash, input.password))) {
    return recordFail("invalid", "Wrong password");
  }

  if (portal === "clinic") {
    const clinicMemberships = await withPlatform((tx) =>
      tx.membership.findMany({
        where: { userId: user.id, status: "active" },
        include: { clinic: { select: { id: true, status: true, deletedAt: true } } },
      }),
    );
    const activeClinics = clinicMemberships.filter((m) => !m.clinic.deletedAt && m.clinic.status !== "suspended");
    if (activeClinics.length === 0) {
      await revokeAllSessions(user.id);
      if (clinicMemberships.length > 0) {
        return { ok: false, code: "clinic_suspended" };
      }
      return { ok: false, code: "invalid" };
    }
  }

  let usedRecoveryCodeId: string | null = null;
  if (user.twoFactor && user.totpSecretEnc) {
    if (!input.code?.trim()) return { ok: false, code: "2fa_required" };
    const cleanCode = input.code.trim();
    const totpValid = verifyTotp(decrypt(user.totpSecretEnc), cleanCode);
    if (!totpValid) {
      const normalizedRecovery = cleanCode.replace(/[^A-Z0-9]/gi, "").toUpperCase();
      if (normalizedRecovery.length >= 8) {
        const hash = sha256(normalizedRecovery);
        const matched = await withPlatform((tx) =>
          tx.recoveryCode.findFirst({ where: { userId: user.id, codeHash: hash, usedAt: null } }),
        );
        if (matched) {
          usedRecoveryCodeId = matched.id;
        }
      }
      if (!usedRecoveryCodeId) {
        return recordFail("2fa_invalid", "Invalid 2FA or recovery code");
      }
    }
  }

  const now = new Date();
  let emailJobIds: string[] = [];

  const result = await withPlatform(async (tx) => {
    if (usedRecoveryCodeId) {
      await tx.recoveryCode.update({ where: { id: usedRecoveryCodeId }, data: { usedAt: now } });
      await audit(
        tx,
        { id: user.id, name: user.name, role: (user.platformRole as Role) ?? "front_desk", ip: input.ip, userAgent: input.userAgent },
        { action: "Used single-use 2FA recovery code", category: "security", target: email },
      );
    }

    const priorSuccessCount = await tx.loginAttempt.count({ where: { userId: user.id, success: true } });
    const knownDevice =
      priorSuccessCount === 0
        ? true
        : !!(await tx.loginAttempt.findFirst({
            where: { userId: user.id, success: true, ip: input.ip, userAgent: input.userAgent },
          }));

    const session = await tx.authSession.create({
      data: {
        userId: user.id,
        ip: input.ip,
        userAgent: input.userAgent,
        lastReauthAt: now,
        expiresAt: new Date(Date.now() + SESSION_MAX_AGE_SEC * 1000),
      },
    });

    await tx.loginAttempt.create({
      data: { userId: user.id, email, ip: input.ip, userAgent: input.userAgent, success: true, reason: knownDevice ? null : "new_device" },
    });

    await tx.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: now } });

    const memberships = await tx.membership.findMany({
      where: { userId: user.id, status: "active", clinic: { deletedAt: null, status: { not: "suspended" } } },
      select: { clinicId: true, role: true },
    });
    const role = (user.platformRole ?? memberships[0]?.role ?? "front_desk") as Role;
    await audit(
      tx,
      { id: user.id, name: user.name, role, ip: input.ip, userAgent: input.userAgent },
      {
        action: "Logged in",
        category: "login",
        target: user.platformRole ? "Super admin panel" : "Clinic panel",
        details: usedRecoveryCodeId
          ? "Password + recovery code"
          : user.twoFactor
            ? "Password + 2FA"
            : testMode
              ? "Password (test mode)"
              : "Password (2FA setup required)",
      },
    );

    if (!knownDevice) {
      const id = await queuePlatformEmail(tx, {
        to: user.email,
        template: {
          key: "new_device_login",
          recipientName: user.name,
          ip: input.ip,
          userAgent: input.userAgent,
          at: now.toISOString(),
          accountUrl: user.platformRole ? `${baseAppUrl()}/admin/account` : `${baseAppUrl()}/clinic`,
        },
      });
      emailJobIds = [id];
    }

    if (memberships.length) {
      await tx.clinic.updateMany({ where: { id: { in: memberships.map((m) => m.clinicId) } }, data: { lastLoginAt: now } });
    }
    return { ok: true as const, sessionId: session.id, userId: user.id };
  });

  if (emailJobIds.length) await dispatchEmailJobs(emailJobIds);
  return result;
}

export async function revokeSession(sessionId: string) {
  await prisma.authSession.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
}

export async function revokeAllSessions(userId: string) {
  await prisma.authSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
}

export async function revokeOtherSessions(userId: string, keepSessionId: string) {
  await prisma.authSession.updateMany({
    where: { userId, id: { not: keepSessionId }, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}
