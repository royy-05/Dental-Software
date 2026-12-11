import { z } from "zod";
import { withPlatform, withTenant } from "./db";
import { ApiError } from "./errors";
import { hashManageToken, verifyManageToken } from "./links";
import { dbToWall } from "./mappers";
import { loadClinic } from "./services/clinic";
import { fromWall, nowInZone } from "@/lib/time";

export const slugParams = z.object({ slug: z.string().regex(/^[a-z0-9-]{3,80}$/) });
export const tokenParams = z.object({ token: z.string().min(20).max(400) });

export interface ResolvedManageToken {
  appointmentId: string;
  clinicId: string;
  cutoffHours: number;
  clinicContact: {
    name: string;
    slug: string;
    phone: string;
    email: string;
    timeZone: string;
  };
}

/**
 * Resolve a signed, single-active hashed manage-booking token.
 * Rejects tampered, revoked, expired, or suspended-clinic tokens, while supplying clinic contact info when safely resolvable.
 */
export async function resolveManageToken(token: string): Promise<ResolvedManageToken> {
  const v = verifyManageToken(token);
  const tokenHash = hashManageToken(token);

  const row = await withPlatform((tx) =>
    tx.manageToken.findUnique({
      where: { tokenHash },
      include: {
        clinic: {
          select: { id: true, name: true, slug: true, phone: true, email: true, timeZone: true, cutoffHours: true, status: true, deletedAt: true },
        },
        appointment: {
          select: { id: true, version: true },
        },
      },
    }),
  );

  if (!row || row.clinic.deletedAt || ["suspended", "churned"].includes(row.clinic.status)) {
    if (!v.ok) {
      throw new ApiError(410, "link_invalid", "This booking link is no longer valid.");
    }
    // Check fallback if HMAC verified cleanly and legacy appointment exists without ManageToken row
    throw new ApiError(410, "link_invalid", "This booking link is no longer valid.");
  }

  const clinicContact = {
    name: row.clinic.name,
    slug: row.clinic.slug,
    phone: row.clinic.phone,
    email: row.clinic.email,
    timeZone: row.clinic.timeZone,
  };

  if (!v.ok || row.revokedAt !== null || row.expiresAt.getTime() <= Date.now() || row.appointment.version !== v.payload.version) {
    throw new ApiError(410, "link_invalid", "This booking link has expired or been replaced.", { clinicContact });
  }

  return {
    appointmentId: row.appointment.id,
    clinicId: row.clinicId,
    cutoffHours: row.clinic.cutoffHours,
    clinicContact,
  };
}

export async function assertInsideWindow(clinicId: string, appointmentId: string, cutoffHours?: number) {
  await withTenant(clinicId, async (tx) => {
    const [row, clinic, cRow] = await Promise.all([
      tx.appointment.findUniqueOrThrow({ where: { id: appointmentId }, select: { start: true, status: true } }),
      loadClinic(tx, clinicId),
      tx.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { cutoffHours: true, phone: true } }),
    ]);
    if (!["pending", "unconfirmed", "confirmed"].includes(row.status)) {
      throw new ApiError(409, "not_active", "This appointment can no longer be changed online.");
    }
    const hours = (fromWall(dbToWall(row.start)).getTime() - nowInZone(clinic.timeZone).getTime()) / 3600000;
    const windowH = cutoffHours ?? cRow.cutoffHours ?? 24;
    if (hours < windowH) {
      throw new ApiError(
        409,
        "outside_window",
        `Online changes close ${windowH} hours before your visit. Please call ${cRow.phone || clinic.name}.`,
      );
    }
  });
}
