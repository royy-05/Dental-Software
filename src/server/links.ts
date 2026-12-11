import { randomBytes } from "node:crypto";
import { hmac, safeEqual, sha256 } from "./auth/crypto";
import { linkSecret } from "./env";
import type { Tx } from "./db";

export interface LinkPayload {
  appointmentId: string;
  version: number;
  expiresAt: number; // epoch seconds
}

const enc = (b: Buffer | string) => Buffer.from(b).toString("base64url");

export function signManageToken(p: LinkPayload): string {
  const nonce = randomBytes(12).toString("hex");
  const payload = enc(`${p.appointmentId}.${p.version}.${p.expiresAt}.${nonce}`);
  return `${payload}.${enc(hmac(linkSecret(), payload))}`;
}

export function hashManageToken(token: string): string {
  return sha256(token);
}

export type VerifyResult =
  | { ok: true; payload: LinkPayload }
  | { ok: false; reason: "malformed" | "bad_signature" | "expired" };

export function verifyManageToken(token: string, now = Date.now()): VerifyResult {
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1] || token.length > 400) return { ok: false, reason: "malformed" };
  const [payload, sig] = parts;
  let sigBuf: Buffer;
  try {
    sigBuf = Buffer.from(sig, "base64url");
  } catch {
    return { ok: false, reason: "malformed" };
  }
  if (!safeEqual(hmac(linkSecret(), payload), sigBuf)) return { ok: false, reason: "bad_signature" };
  const raw = Buffer.from(payload, "base64url").toString("utf8").split(".");
  if (raw.length < 3) return { ok: false, reason: "malformed" };
  const [appointmentId, version, expiresAt] = raw;
  const v = Number(version);
  const exp = Number(expiresAt);
  if (!appointmentId || !Number.isInteger(v) || !Number.isFinite(exp)) return { ok: false, reason: "malformed" };
  if (exp * 1000 < now) return { ok: false, reason: "expired" };
  return { ok: true, payload: { appointmentId, version: v, expiresAt: exp } };
}

export function manageTokenFor(appt: { id: string; version: number; startUtc: Date; endUtc?: Date }): string {
  const expiryDate = appt.endUtc ?? appt.startUtc;
  return signManageToken({
    appointmentId: appt.id,
    version: appt.version,
    expiresAt: Math.floor(expiryDate.getTime() / 1000),
  });
}

/**
 * Single active manage token per appointment stored hashed in manage_tokens.
 * Invalidates any prior active tokens for the appointment and issues a fresh one valid until appointment end.
 */
export async function issueManageToken(
  tx: Tx,
  opts: { clinicId: string; appointmentId: string; version: number; endUtc: Date },
): Promise<string> {
  const now = new Date();
  await tx.manageToken.updateMany({
    where: { appointmentId: opts.appointmentId, revokedAt: null },
    data: { revokedAt: now },
  });
  const token = signManageToken({
    appointmentId: opts.appointmentId,
    version: opts.version,
    expiresAt: Math.floor(opts.endUtc.getTime() / 1000),
  });
  await tx.manageToken.create({
    data: {
      clinicId: opts.clinicId,
      appointmentId: opts.appointmentId,
      tokenHash: hashManageToken(token),
      expiresAt: opts.endUtc,
    },
  });
  return token;
}

export async function revokeManageTokens(tx: Tx, appointmentId: string): Promise<void> {
  await tx.manageToken.updateMany({
    where: { appointmentId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export function manageUrl(baseUrl: string, slug: string, token: string): string {
  return `${baseUrl.replace(/\/$/, "")}/book/${slug}/manage/${token}`;
}
