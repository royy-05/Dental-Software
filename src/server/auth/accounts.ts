import { randomBytes } from "crypto";
import type { Role } from "@/types";
import { ROLE_LABELS } from "@/types";
import { qrToSvg } from "@/lib/qr";
import { isTestMode } from "@/lib/env";
import { prisma, withPlatform, type Tx } from "../db";
import { audit, type Actor } from "../audit";
import { badRequest, conflict, forbidden, notFound } from "../errors";
import { dispatchEmailJobs, queuePlatformEmail, baseAppUrl } from "../messaging/templates";
import { enforce, LIMITS } from "../rate-limit";
import { checkPasswordStrength, hashPassword, verifyPassword } from "./password";
import { decrypt, encrypt, randomToken, sha256 } from "./crypto";
import { generateTotpSecret, otpauthUrl, verifyTotp } from "./totp";
import { revokeAllSessions, revokeOtherSessions } from "./login";
import type { AuthContext } from "./context";

const INVITE_TTL_MS = 7 * 24 * 3600 * 1000;
const RESET_TTL_MS = 60 * 60 * 1000;

function generateRecoveryCodesList(count = 10): { plain: string[]; hashes: string[] } {
  const plain: string[] = [];
  const hashes: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = randomBytes(4).toString("hex").toUpperCase();
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
    plain.push(formatted);
    hashes.push(sha256(raw));
  }
  return { plain, hashes };
}

async function issueAuthResetToken(tx: Tx, userId: string): Promise<string> {
  const token = randomToken(32);
  await tx.authToken.updateMany({ where: { userId, type: "reset", usedAt: null }, data: { usedAt: new Date() } });
  await tx.authToken.create({
    data: { userId, type: "reset", tokenHash: sha256(token), expiresAt: new Date(Date.now() + RESET_TTL_MS) },
  });
  return token;
}

export async function createPlatformInvite(
  tx: Tx,
  actor: Actor,
  input: { email: string; name: string; role: "super_admin" | "support_agent" | "billing_admin" },
) {
  const email = input.email.trim().toLowerCase();
  if (await tx.user.findUnique({ where: { email } })) {
    throw conflict("A user with that email already exists.");
  }
  await tx.invite.updateMany({
    where: { email, kind: "platform", acceptedAt: null, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  const invite = await tx.invite.create({
    data: {
      kind: "platform",
      email,
      name: input.name.trim(),
      role: input.role,
      invitedByUserId: actor.id === "system" ? null : actor.id,
      invitedByName: actor.name,
      tokenHash: sha256(token),
      expiresAt,
    },
  });
  await audit(tx, actor, {
    action: `Invited platform user as ${input.role}`,
    category: "user",
    target: email,
    after: { email, name: invite.name, role: input.role },
  });
  const inviteUrl = `${baseAppUrl()}/admin/invite/${token}`;
  const emailLogId = await queuePlatformEmail(tx, {
    to: email,
    template: {
      key: "platform_invite",
      inviterName: actor.name,
      inviteeName: invite.name,
      roleLabel: ROLE_LABELS[input.role],
      inviteUrl,
      expiresDays: 7,
    },
  });
  return { inviteId: invite.id, emailLogId };
}

export async function createClinicOwnerInvite(
  tx: Tx,
  actor: Actor,
  input: { clinicId: string; clinicName: string; email: string; name: string },
) {
  const email = input.email.trim().toLowerCase();
  await tx.invite.updateMany({
    where: { clinicId: input.clinicId, kind: "clinic_owner", acceptedAt: null, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  const invite = await tx.invite.create({
    data: {
      kind: "clinic_owner",
      email,
      name: input.name.trim(),
      role: "clinic_owner",
      clinicId: input.clinicId,
      invitedByUserId: actor.id === "system" ? null : actor.id,
      invitedByName: actor.name,
      tokenHash: sha256(token),
      expiresAt,
    },
  });
  await audit(tx, actor, {
    action: "Invited clinic owner",
    category: "user",
    target: email,
    clinicId: input.clinicId,
    after: { email, name: invite.name, clinicId: input.clinicId },
  });
  const inviteUrl = `${baseAppUrl()}/clinic/invite/${token}`;
  const emailLogId = await queuePlatformEmail(tx, {
    to: email,
    clinicId: input.clinicId,
    template: {
      key: "clinic_owner_invite",
      inviterName: actor.name,
      ownerName: invite.name,
      clinicName: input.clinicName,
      inviteUrl,
      expiresDays: 7,
    },
  });
  return { inviteId: invite.id, emailLogId };
}

export async function createClinicStaffInvite(
  tx: Tx,
  actor: Actor,
  input: { clinicId: string; clinicName: string; email: string; name: string; role: "clinic_owner" | "clinic_manager" | "front_desk" },
) {
  const email = input.email.trim().toLowerCase();
  const existingUser = await tx.user.findUnique({ where: { email }, include: { memberships: true } });
  if (existingUser?.platformRole) {
    throw conflict("Platform accounts cannot be added as clinic staff.");
  }
  if (existingUser && existingUser.memberships.some((m) => m.clinicId === input.clinicId)) {
    throw conflict("This user already belongs to the clinic.");
  }
  await tx.invite.updateMany({
    where: { email, clinicId: input.clinicId, acceptedAt: null, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  const invite = await tx.invite.create({
    data: {
      kind: input.role === "clinic_owner" ? "clinic_owner" : "clinic_staff",
      email,
      name: input.name.trim(),
      role: input.role,
      clinicId: input.clinicId,
      invitedByUserId: actor.id === "system" ? null : actor.id,
      invitedByName: actor.name,
      tokenHash: sha256(token),
      expiresAt,
    },
  });
  await audit(tx, actor, {
    action: `Invited clinic member as ${input.role}`,
    category: "user",
    target: email,
    clinicId: input.clinicId,
    after: { email, name: invite.name, role: input.role },
  });
  const inviteUrl = `${baseAppUrl()}/clinic/invite/${token}`;
  const emailLogId = await queuePlatformEmail(tx, {
    to: email,
    clinicId: input.clinicId,
    template: {
      key: "clinic_staff_invite",
      inviterName: actor.name,
      staffName: invite.name,
      clinicName: input.clinicName,
      roleLabel: ROLE_LABELS[input.role],
      inviteUrl,
      expiresDays: 7,
    },
  });
  return { inviteId: invite.id, emailLogId };
}

export async function resendInviteById(tx: Tx, actor: Actor, inviteId: string) {
  const current = await tx.invite.findUnique({ where: { id: inviteId }, include: { clinic: true } });
  if (!current || current.acceptedAt || current.revokedAt) throw notFound("Pending invite");
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  await tx.invite.update({
    where: { id: current.id },
    data: { tokenHash: sha256(token), expiresAt, invitedByUserId: actor.id === "system" ? null : actor.id, invitedByName: actor.name },
  });
  await audit(tx, actor, {
    action: "Resent invite",
    category: "user",
    target: current.email,
    clinicId: current.clinicId,
  });
  const pathPrefix = current.kind === "platform" ? "/admin/invite" : "/clinic/invite";
  const inviteUrl = `${baseAppUrl()}${pathPrefix}/${token}`;
  const emailLogId = await queuePlatformEmail(tx, {
    to: current.email,
    clinicId: current.clinicId,
    template:
      current.kind === "clinic_owner"
        ? {
            key: "clinic_owner_invite",
            inviterName: actor.name,
            ownerName: current.name,
            clinicName: current.clinic?.name ?? "Clinic",
            inviteUrl,
            expiresDays: 7,
          }
        : current.kind === "clinic_staff"
          ? {
              key: "clinic_staff_invite",
              inviterName: actor.name,
              staffName: current.name,
              clinicName: current.clinic?.name ?? "Clinic",
              roleLabel: ROLE_LABELS[current.role as Role] ?? current.role,
              inviteUrl,
              expiresDays: 7,
            }
          : {
              key: "platform_invite",
              inviterName: actor.name,
              inviteeName: current.name,
              roleLabel: ROLE_LABELS[current.role as Role] ?? current.role,
              inviteUrl,
              expiresDays: 7,
            },
  });
  return { emailLogId, inviteId: current.id, email: current.email, expiresAt };
}

export async function revokeInviteById(tx: Tx, actor: Actor, inviteId: string) {
  const current = await tx.invite.findUnique({ where: { id: inviteId } });
  if (!current || current.acceptedAt || current.revokedAt) throw notFound("Pending invite");
  await tx.invite.update({ where: { id: current.id }, data: { revokedAt: new Date() } });
  await audit(tx, actor, {
    action: "Revoked invite",
    category: "user",
    target: current.email,
    clinicId: current.clinicId,
  });
}

export async function describeInvite(token: string) {
  const hash = sha256(token);
  const inv = await withPlatform((tx) => tx.invite.findUnique({ where: { tokenHash: hash }, include: { clinic: { select: { name: true } } } }));
  if (inv) {
    if (inv.acceptedAt || inv.revokedAt || inv.expiresAt.getTime() < Date.now()) {
      throw badRequest("This invitation link is invalid or has expired.");
    }
    return {
      email: inv.email,
      name: inv.name,
      role: inv.role,
      kind: inv.kind,
      invitedByName: inv.invitedByName,
      clinicName: inv.clinic?.name,
    };
  }
  const row = await prisma.authToken.findUnique({ where: { tokenHash: hash }, include: { user: true } });
  if (!row || row.type !== "invite" || row.usedAt || row.expiresAt.getTime() < Date.now()) {
    throw badRequest("This invitation link is invalid or has expired.");
  }
  return { email: row.user.email, name: row.user.name, role: row.user.platformRole ?? "clinic_owner", kind: "platform" };
}

export async function acceptInvite(input: { token: string; password: string; name?: string; ip: string; userAgent?: string }) {
  const hash = sha256(input.token);
  const inv = await withPlatform((tx) => tx.invite.findUnique({ where: { tokenHash: hash } }));
  if (inv) {
    if (inv.acceptedAt || inv.revokedAt || inv.expiresAt.getTime() < Date.now()) {
      throw badRequest("This invitation link is invalid or has expired.");
    }
    const problem = checkPasswordStrength(input.password, inv.email);
    if (problem) throw badRequest(problem);
    const passwordHash = await hashPassword(input.password);
    const displayName = input.name?.trim() || inv.name;
    const now = new Date();

    await withPlatform(async (tx) => {
      let user = await tx.user.findUnique({ where: { email: inv.email } });
      if (user) {
        user = await tx.user.update({
          where: { id: user.id },
          data: {
            name: displayName,
            passwordHash,
            passwordChangedAt: now,
            active: true,
            ...(inv.kind === "platform" ? { platformRole: inv.role, forceTwoFactor: !isTestMode() } : {}),
          },
        });
      } else {
        user = await tx.user.create({
          data: {
            email: inv.email,
            name: displayName,
            passwordHash,
            passwordChangedAt: now,
            platformRole: inv.kind === "platform" ? inv.role : null,
            forceTwoFactor: !isTestMode(),
            twoFactor: false,
            active: true,
            invitedAt: inv.createdAt,
          },
        });
      }
      if ((inv.kind === "clinic_owner" || inv.kind === "clinic_staff") && inv.clinicId) {
        const assignedRole = inv.kind === "clinic_owner" ? "clinic_owner" : inv.role;
        await tx.membership.upsert({
          where: { userId_clinicId: { userId: user.id, clinicId: inv.clinicId } },
          create: { clinicId: inv.clinicId, userId: user.id, role: assignedRole, status: "active" },
          update: { role: assignedRole, status: "active" },
        });
        if (assignedRole === "clinic_owner") {
          await tx.clinic.updateMany({
            where: { id: inv.clinicId, ownerUserId: null },
            data: { ownerUserId: user.id },
          });
        }
      }
      await tx.invite.update({ where: { id: inv.id }, data: { acceptedAt: now, userId: user.id } });
      await audit(
        tx,
        { id: user.id, name: displayName, role: (inv.role as Role) ?? "clinic_owner", ip: input.ip, userAgent: input.userAgent },
        { action: "Accepted invite and set password", category: "user", target: inv.email, clinicId: inv.clinicId },
      );
    });
    return { email: inv.email, kind: inv.kind, requireTwoFactorSetup: !isTestMode() };
  }

  const row = await prisma.authToken.findUnique({ where: { tokenHash: hash }, include: { user: true } });
  if (!row || row.type !== "invite" || row.usedAt || row.expiresAt.getTime() < Date.now()) {
    throw badRequest("This invitation link is invalid or has expired.");
  }
  const problem = checkPasswordStrength(input.password, row.user.email);
  if (problem) throw badRequest(problem);
  const passwordHash = await hashPassword(input.password);
  await withPlatform(async (tx) => {
    await tx.authToken.update({ where: { id: row.id }, data: { usedAt: new Date() } });
    await tx.user.update({
      where: { id: row.userId },
      data: { passwordHash, passwordChangedAt: new Date(), name: input.name?.trim() || row.user.name, forceTwoFactor: !isTestMode() },
    });
    await audit(
      tx,
      { id: row.userId, name: row.user.name, role: (row.user.platformRole as Role) ?? "front_desk", ip: input.ip, userAgent: input.userAgent },
      { action: "Accepted invite and set password", category: "user", target: row.user.email },
    );
  });
  return { email: row.user.email, kind: "platform", requireTwoFactorSetup: !isTestMode() };
}

export async function requestPasswordReset(email: string, ip: string, opts: { actor?: Actor } = {}) {
  if (!opts.actor) await enforce(`reset:ip:${ip}`, LIMITS.passwordResetPerIp.limit, LIMITS.passwordResetPerIp.windowSec);
  const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!user || !user.active) return;

  const emailLogId = await withPlatform(async (tx) => {
    const token = await issueAuthResetToken(tx, user.id);
    if (opts.actor) await audit(tx, opts.actor, { action: "Sent password reset email", category: "user", target: user.email });
    const resetPath = user.platformRole ? `/admin/reset-password/${token}` : `/clinic/reset-password/${token}`;
    return queuePlatformEmail(tx, {
      to: user.email,
      template: {
        key: "password_reset",
        recipientName: user.name,
        resetUrl: `${baseAppUrl()}${resetPath}`,
        expiresMinutes: 60,
      },
    });
  });

  await dispatchEmailJobs([emailLogId]);
}

export async function resetPassword(input: { token: string; password: string; ip: string; userAgent?: string }) {
  const row = await prisma.authToken.findUnique({ where: { tokenHash: sha256(input.token) }, include: { user: true } });
  if (!row || row.type !== "reset" || row.usedAt || row.expiresAt.getTime() < Date.now()) {
    throw badRequest("This reset link is invalid or has expired.");
  }
  const problem = checkPasswordStrength(input.password, row.user.email);
  if (problem) throw badRequest(problem);
  const passwordHash = await hashPassword(input.password);
  const now = new Date();

  const emailLogId = await withPlatform(async (tx) => {
    await tx.authToken.update({ where: { id: row.id }, data: { usedAt: now } });
    await tx.user.update({ where: { id: row.userId }, data: { passwordHash, passwordChangedAt: now, failedLogins: 0, lockedUntil: null } });
    await audit(
      tx,
      { id: row.userId, name: row.user.name, role: (row.user.platformRole as Role) ?? "front_desk", ip: input.ip, userAgent: input.userAgent },
      { action: "Reset password", category: "user", target: row.user.email },
    );
    return queuePlatformEmail(tx, {
      to: row.user.email,
      template: {
        key: "password_changed",
        recipientName: row.user.name,
        accountUrl: `${baseAppUrl()}/admin/account`,
        changedAt: now.toISOString(),
      },
    });
  });

  await revokeAllSessions(row.userId);
  await dispatchEmailJobs([emailLogId]);
}

export async function changePassword(
  userId: string,
  current: string,
  next: string,
  actor: Actor,
  currentSessionId: string,
) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await verifyPassword(user.passwordHash, current))) throw badRequest("Current password is wrong.");
  const problem = checkPasswordStrength(next, user.email);
  if (problem) throw badRequest(problem);
  const passwordHash = await hashPassword(next);
  const now = new Date();

  const emailLogId = await withPlatform(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { passwordHash, passwordChangedAt: now } });
    await audit(tx, actor, { action: "Changed password", category: "user", target: user.email });
    return queuePlatformEmail(tx, {
      to: user.email,
      template: {
        key: "password_changed",
        recipientName: user.name,
        accountUrl: user.platformRole ? `${baseAppUrl()}/admin/account` : `${baseAppUrl()}/clinic`,
        changedAt: now.toISOString(),
      },
    });
  });

  await revokeOtherSessions(userId, currentSessionId);
  await dispatchEmailJobs([emailLogId]);
}

export async function reauthenticateSession(
  auth: AuthContext,
  input: { password?: string; code?: string },
  actor: Actor,
) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: auth.userId } });
  let verified = false;
  if (input.password) {
    verified = await verifyPassword(user.passwordHash, input.password);
  }
  if (!verified && input.code && user.twoFactor && user.totpSecretEnc) {
    verified = verifyTotp(decrypt(user.totpSecretEnc), input.code);
  }
  if (!verified) throw badRequest("Password or verification code is invalid.");

  const now = new Date();
  await withPlatform(async (tx) => {
    await tx.authSession.update({ where: { id: auth.sessionId }, data: { lastReauthAt: now } });
    await audit(tx, actor, { action: "Re-authenticated session", category: "security", target: user.email });
  });
}

// ---------- TOTP 2FA & Recovery Codes ----------

export async function startTotpSetup(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.twoFactor) throw conflict("Two-factor authentication is already enabled.");
  const secret = generateTotpSecret();
  await prisma.user.update({ where: { id: userId }, data: { totpSecretEnc: encrypt(secret) } });
  const uri = otpauthUrl(secret, user.email);
  return { secret, otpauthUrl: uri, qrSvg: qrToSvg(uri) };
}

export async function confirmTotpSetup(userId: string, code: string, actor: Actor) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.totpSecretEnc) throw badRequest("Start two-factor setup first.");
  if (!verifyTotp(decrypt(user.totpSecretEnc), code)) {
    throw badRequest("That code is not right. Check the time on your authenticator and try again.");
  }
  const { plain, hashes } = generateRecoveryCodesList(10);
  await withPlatform(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { twoFactor: true, forceTwoFactor: false } });
    await tx.recoveryCode.deleteMany({ where: { userId } });
    await tx.recoveryCode.createMany({ data: hashes.map((codeHash) => ({ userId, codeHash })) });
    await audit(tx, actor, { action: "Enabled 2FA and generated recovery codes", category: "security", target: user.email });
  });
  return { ok: true, recoveryCodes: plain };
}

export async function regenerateRecoveryCodes(userId: string, actor: Actor) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.twoFactor) throw badRequest("Enable two-factor authentication first.");
  const { plain, hashes } = generateRecoveryCodesList(10);
  await withPlatform(async (tx) => {
    await tx.recoveryCode.deleteMany({ where: { userId } });
    await tx.recoveryCode.createMany({ data: hashes.map((codeHash) => ({ userId, codeHash })) });
    await audit(tx, actor, { action: "Regenerated 2FA recovery codes", category: "security", target: user.email });
  });
  return { recoveryCodes: plain };
}

export async function adminResetTwoFactor(targetUserId: string, actor: Actor) {
  const user = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!user) throw notFound("User");

  const emailLogId = await withPlatform(async (tx) => {
    await tx.user.update({
      where: { id: targetUserId },
      data: { twoFactor: false, forceTwoFactor: true, totpSecretEnc: null },
    });
    await tx.recoveryCode.deleteMany({ where: { userId: targetUserId } });
    await audit(tx, actor, {
      action: "Reset user 2FA",
      category: "security",
      target: `${user.name} (${user.email})`,
      before: { twoFactor: user.twoFactor },
      after: { twoFactor: false, forceTwoFactor: true },
    });
    return queuePlatformEmail(tx, {
      to: user.email,
      template: {
        key: "two_factor_reset",
        recipientName: user.name,
        resetByName: actor.name,
        loginUrl: `${baseAppUrl()}/admin/login`,
      },
    });
  });

  await revokeAllSessions(targetUserId);
  await dispatchEmailJobs([emailLogId]);
}

export async function clinicResetMemberTwoFactor(clinicId: string, targetUserId: string, actor: Actor) {
  const m = await withPlatform((tx) =>
    tx.membership.findUnique({ where: { userId_clinicId: { userId: targetUserId, clinicId } }, include: { user: true } }),
  );
  if (!m) throw notFound("Clinic team member");
  if (m.user.platformRole) throw forbidden("Platform team members must be managed by Super Admin.");

  const emailLogId = await withPlatform(async (tx) => {
    await tx.user.update({
      where: { id: targetUserId },
      data: { twoFactor: false, forceTwoFactor: true, totpSecretEnc: null },
    });
    await tx.recoveryCode.deleteMany({ where: { userId: targetUserId } });
    await audit(tx, actor, {
      action: "Reset team member 2FA",
      category: "security",
      target: `${m.user.name} (${m.user.email})`,
      clinicId,
      before: { twoFactor: m.user.twoFactor },
      after: { twoFactor: false, forceTwoFactor: true },
    });
    return queuePlatformEmail(tx, {
      to: m.user.email,
      clinicId,
      template: {
        key: "two_factor_reset",
        recipientName: m.user.name,
        resetByName: actor.name,
        loginUrl: `${baseAppUrl()}/clinic/login`,
      },
    });
  });

  await revokeAllSessions(targetUserId);
  await dispatchEmailJobs([emailLogId]);
}

export async function disableTotp(userId: string, password: string, code: string, actor: Actor) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.forceTwoFactor || user.platformRole) {
    throw forbidden("Two-factor authentication is mandatory for platform accounts.");
  }
  if (!(await verifyPassword(user.passwordHash, password))) throw badRequest("Password is wrong.");
  if (!user.totpSecretEnc || !verifyTotp(decrypt(user.totpSecretEnc), code)) throw badRequest("That code is not right.");
  await withPlatform(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { twoFactor: false, totpSecretEnc: null } });
    await tx.recoveryCode.deleteMany({ where: { userId } });
    await audit(tx, actor, { action: "Disabled 2FA", category: "security", target: user.email });
  });
}
