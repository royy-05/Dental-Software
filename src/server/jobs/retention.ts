import type { PlatformSettings } from "@/types";
import { withPlatform, withTenant } from "../db";
import { audit, SYSTEM_ACTOR } from "../audit";
import { wallToDb } from "../mappers";

/**
 * Patient data retention (section 8): each clinic keeps patient records for `retentionDays` (or the platform
 * default). Patients whose last appointment ended before the cutoff, and who have no upcoming appointment, are
 * deleted together with their appointments, consents and messages. Runs from the hourly tick; audited per clinic.
 */
export async function purgeExpiredPatientData(now = new Date()): Promise<{ clinics: number; patients: number }> {
  const platform = await withPlatform((tx) => tx.platformSetting.findUnique({ where: { id: "platform" } }));
  const defaultDays = (platform?.value as unknown as PlatformSettings | null)?.dataRetentionDays ?? 365 * 7;
  const clinics = await withPlatform((tx) => tx.clinic.findMany({ where: { deletedAt: null }, select: { id: true, retentionDays: true } }));
  let total = 0;
  let touched = 0;
  for (const c of clinics) {
    const days = c.retentionDays ?? defaultDays;
    const cutoff = new Date(now.getTime() - days * 86400000);
    const cutoffWall = wallToDb(cutoff.toISOString().slice(0, 16));
    const n = await withTenant(c.id, async (tx) => {
      const stale = await tx.$queryRaw<{ id: string }[]>`
        SELECT p.id FROM patients p
        WHERE p.clinic_id = ${c.id} AND p.created_at < ${cutoff}
          AND NOT EXISTS (SELECT 1 FROM appointments a WHERE a.patient_id = p.id AND a.start >= ${cutoffWall})`;
      if (!stale.length) return 0;
      const ids = stale.map((s) => s.id);
      await tx.messageLog.deleteMany({ where: { appointment: { patientId: { in: ids } } } });
      await tx.patient.deleteMany({ where: { id: { in: ids } } });
      await audit(tx, SYSTEM_ACTOR, { action: `Purged ${ids.length} patient record${ids.length === 1 ? "" : "s"} past the retention period`, category: "settings", target: "Data retention", clinicId: c.id, details: `${days} days` });
      return ids.length;
    });
    if (n) {
      total += n;
      touched++;
    }
  }
  return { clinics: touched, patients: total };
}

/**
 * Clinic hard-purge (section 6.2): permanently deletes clinics that were soft-deleted
 * at least `graceDays` (default 30) days ago along with all tenant data. Audited on the platform log.
 */
export async function purgeDeletedClinics(now = new Date(), graceDays = 30): Promise<{ clinics: number }> {
  const cutoff = new Date(now.getTime() - graceDays * 86400000);
  const candidates = await withPlatform((tx) =>
    tx.clinic.findMany({
      where: { deletedAt: { lte: cutoff } },
      select: { id: true, name: true, slug: true },
    }),
  );
  if (!candidates.length) return { clinics: 0 };
  let purged = 0;
  for (const c of candidates) {
    await withPlatform(async (tx) => {
      await tx.authSession.updateMany({
        where: { impersonationClinic: c.id },
        data: { impersonationClinic: null, impersonationReason: null, impersonationAt: null },
      });
      await tx.widgetEvent.deleteMany({ where: { clinicId: c.id } });
      await tx.widgetSession.deleteMany({ where: { clinicId: c.id } });
      await tx.clinic.delete({ where: { id: c.id } });
      await audit(tx, SYSTEM_ACTOR, {
        action: `Hard-purged soft-deleted clinic after ${graceDays} days`,
        category: "clinic",
        target: c.name,
        clinicId: c.id,
        details: `slug=${c.slug}`,
      });
    });
    purged++;
  }
  return { clinics: purged };
}
