import { randomInt } from "node:crypto";
import { hmac, safeEqual } from "../auth/crypto";
import { isTestMode, linkSecret } from "../env";
import { withTenant, type Tx } from "../db";
import { ApiError } from "../errors";
import { enforce } from "../rate-limit";
import { loadClinic } from "./clinic";
import { effectiveTemplates, type QueuedJob } from "./notify";
import { PHASE_C_TEMPLATE_DEFAULTS, renderTemplate } from "@/lib/notify";

const CODE_TTL_MS = 10 * 60_000;
const RESEND_COOLDOWN_MS = 60_000;
const VERIFIED_SESSION_TTL_MS = 30 * 60_000;
const MAX_VERIFY_ATTEMPTS = 5;

function hashCode(clinicId: string, sessionId: string, email: string, code: string): string {
  return hmac(linkSecret(), `${clinicId}:${sessionId}:${email}:${code}`).toString("hex");
}

export async function sendBookingVerificationCode(
  clinicId: string,
  opts: { email: string; sessionId: string; ip: string },
  now = new Date(),
): Promise<{ jobs: QueuedJob[]; resendAfterSec: number; devCode?: string }> {
  const email = opts.email.trim().toLowerCase();

  // Rate limits: 20 per IP per hour, 5 per email per hour
  await enforce(`verify:ip:${opts.ip}`, 20, 3600);
  await enforce(`verify:email:${clinicId}:${email}`, 5, 3600);

  return withTenant(clinicId, async (tx) => {
    const latest = await tx.emailVerification.findFirst({
      where: { clinicId, email, sessionId: opts.sessionId, verifiedAt: null },
      orderBy: { createdAt: "desc" },
    });

    if (latest && now.getTime() - latest.createdAt.getTime() < RESEND_COOLDOWN_MS) {
      const wait = Math.ceil((RESEND_COOLDOWN_MS - (now.getTime() - latest.createdAt.getTime())) / 1000);
      throw new ApiError(429, "rate_limited", `Please wait ${wait} seconds before requesting another code.`, { retryAfter: wait });
    }

    const code = String(randomInt(100000, 1000000));
    const codeHash = hashCode(clinicId, opts.sessionId, email, code);
    const expiresAt = new Date(now.getTime() + CODE_TTL_MS);

    await tx.emailVerification.create({
      data: {
        clinicId,
        email,
        sessionId: opts.sessionId,
        codeHash,
        attempts: 0,
        expiresAt,
        ip: opts.ip,
        createdAt: now,
      },
    });

    const [clinic, templates] = await Promise.all([loadClinic(tx, clinicId), effectiveTemplates(tx, clinicId)]);
    const custom = templates.find((t) => t.event === "booking_verification_code" && t.channel === "email");
    const def = PHASE_C_TEMPLATE_DEFAULTS.booking_verification_code;
    const subject = renderTemplate(custom?.subject || def.subject, { clinic_name: clinic.name, code });
    const body = renderTemplate(custom?.body || def.body, { clinic_name: clinic.name, code });

    const row = await tx.messageLog.create({
      data: {
        clinicId,
        channel: "email",
        direction: "outbound",
        recipientType: "patient",
        to: email,
        event: "booking_verification_code",
        subject,
        body,
        status: "queued",
        createdAt: now,
      },
    });

    return { jobs: [{ messageId: row.id }], resendAfterSec: 60, ...(isTestMode() ? { devCode: code } : {}) };
  });
}

export async function confirmBookingVerificationCode(
  clinicId: string,
  opts: { email: string; sessionId: string; code: string },
  now = new Date(),
): Promise<{ verified: true }> {
  const email = opts.email.trim().toLowerCase();
  const code = opts.code.trim();

  return withTenant(clinicId, async (tx) => {
    const row = await tx.emailVerification.findFirst({
      where: { clinicId, email, sessionId: opts.sessionId, verifiedAt: null },
      orderBy: { createdAt: "desc" },
    });

    if (!row || row.expiresAt.getTime() <= now.getTime()) {
      throw new ApiError(400, "verification_expired", "Verification code expired or invalid. Please request a new code.");
    }

    if (row.attempts >= MAX_VERIFY_ATTEMPTS) {
      throw new ApiError(429, "verification_locked", "Too many incorrect attempts. Please request a new verification code.");
    }

    const expected = hashCode(clinicId, opts.sessionId, email, code);
    const matches = safeEqual(Buffer.from(row.codeHash, "hex"), Buffer.from(expected, "hex"));

    if (!matches) {
      await tx.emailVerification.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
      throw new ApiError(400, "verification_invalid", "Invalid verification code. Please check your email and try again.");
    }

    await tx.emailVerification.update({ where: { id: row.id }, data: { verifiedAt: now } });
    return { verified: true };
  });
}

export async function emailVerificationValid(
  tx: Tx,
  opts: { clinicId: string; email: string; sessionId: string; now?: Date },
): Promise<boolean> {
  const now = opts.now ?? new Date();
  const email = opts.email.trim().toLowerCase();
  const cutoff = new Date(now.getTime() - VERIFIED_SESSION_TTL_MS);
  const row = await tx.emailVerification.findFirst({
    where: {
      clinicId: opts.clinicId,
      email,
      sessionId: opts.sessionId,
      verifiedAt: { gte: cutoff },
    },
    orderBy: { verifiedAt: "desc" },
    select: { id: true },
  });
  return !!row;
}
