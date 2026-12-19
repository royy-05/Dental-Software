import { createPrismaClient, withPlatform } from "../src/server/db";
import { assertDemoEnvGuards } from "../src/server/demo/guards";
import { formatDemoError, type DemoErrorContext } from "../src/server/demo/errors";

/**
 * Shifts all demo dates per clinic by the same day offset in a single transaction per clinic,
 * keeping the appointment window centered relative to today (~60 days behind and ~30 days ahead).
 * Uniform shifting preserves all half-open [start, end) gaps so no overlaps are created.
 */
async function main() {
  const errCtx: DemoErrorContext = { step: "guards" };
  const { dbUrl } = assertDemoEnvGuards({ requirePassword: false });
  const client = createPrismaClient(dbUrl);

  try {
    errCtx.step = "load demo clinics";
    const demoClinics = await client.clinic.findMany({
      where: { isDemo: true },
      select: { id: true, name: true },
    });

    if (demoClinics.length === 0) {
      console.log("No demo clinics found. Run npm run demo:seed first.");
      return;
    }

    const now = new Date();
    const targetMid = new Date(now.getTime() - 15 * 86_400_000);
    let shiftedClinics = 0;

    for (const clinic of demoClinics) {
      errCtx.clinic = clinic.name;
      errCtx.step = "compute date shift";

      const agg = await client.appointment.aggregate({
        where: { clinicId: clinic.id },
        _min: { start: true },
        _max: { start: true },
        _count: { _all: true },
      });

      if (!agg._min.start || !agg._max.start || agg._count._all === 0) {
        continue;
      }

      const currentMid = new Date((agg._min.start.getTime() + agg._max.start.getTime()) / 2);
      const deltaDays = Math.round((targetMid.getTime() - currentMid.getTime()) / 86_400_000);
      if (deltaDays === 0) {
        console.log(`${clinic.name}: already current (0 days shift).`);
        continue;
      }

      const intervalText = `${deltaDays} days`;
      errCtx.step = `shift rows by ${deltaDays} day(s)`;

      await withPlatform(
        async (tx) => {
          await tx.$executeRaw`
            UPDATE appointments
            SET start = start + (${intervalText})::interval,
                "end" = "end" + (${intervalText})::interval,
                created_at = created_at + (${intervalText})::interval,
                consent_at = CASE WHEN consent_at IS NOT NULL THEN consent_at + (${intervalText})::interval ELSE NULL END
            WHERE clinic_id = ${clinic.id}
          `;
          await tx.$executeRaw`
            UPDATE status_history SET at = at + (${intervalText})::interval
            WHERE clinic_id = ${clinic.id}
          `;
          await tx.$executeRaw`
            UPDATE appointment_notes SET at = at + (${intervalText})::interval
            WHERE clinic_id = ${clinic.id}
          `;
          await tx.$executeRaw`
            UPDATE consent_records SET at = at + (${intervalText})::interval
            WHERE clinic_id = ${clinic.id}
          `;
          await tx.$executeRaw`
            UPDATE widget_sessions SET at = at + (${intervalText})::interval
            WHERE clinic_id = ${clinic.id}
          `;
          await tx.$executeRaw`
            UPDATE widget_events SET at = at + (${intervalText})::interval
            WHERE clinic_id = ${clinic.id}
          `;
          await tx.$executeRaw`
            UPDATE message_logs
            SET created_at = created_at + (${intervalText})::interval,
                sent_at = CASE WHEN sent_at IS NOT NULL THEN sent_at + (${intervalText})::interval ELSE NULL END,
                scheduled_for = CASE WHEN scheduled_for IS NOT NULL THEN scheduled_for + (${intervalText})::interval ELSE NULL END
            WHERE clinic_id = ${clinic.id}
          `;
          await tx.$executeRaw`
            UPDATE email_logs
            SET created_at = created_at + (${intervalText})::interval,
                sent_at = CASE WHEN sent_at IS NOT NULL THEN sent_at + (${intervalText})::interval ELSE NULL END
            WHERE clinic_id = ${clinic.id}
          `;
          await tx.$executeRaw`
            UPDATE tickets
            SET created_at = created_at + (${intervalText})::interval,
                first_response_at = CASE WHEN first_response_at IS NOT NULL THEN first_response_at + (${intervalText})::interval ELSE NULL END
            WHERE clinic_id = ${clinic.id}
          `;
          await tx.$executeRaw`
            UPDATE ticket_messages SET at = at + (${intervalText})::interval
            WHERE clinic_id = ${clinic.id}
          `;
          await tx.$executeRaw`
            UPDATE invoices
            SET issued_at = issued_at + (${intervalText})::interval,
                due_at = due_at + (${intervalText})::interval,
                paid_at = CASE WHEN paid_at IS NOT NULL THEN paid_at + (${intervalText})::interval ELSE NULL END
            WHERE clinic_id = ${clinic.id}
          `;
          await tx.$executeRaw`
            UPDATE holidays SET date = (date + (${intervalText})::interval)::date
            WHERE clinic_id = ${clinic.id}
          `;
          await tx.$executeRaw`
            UPDATE provider_time_off
            SET start = (start + (${intervalText})::interval)::date,
                "end" = ("end" + (${intervalText})::interval)::date
            WHERE clinic_id = ${clinic.id}
          `;
          await tx.$executeRaw`
            UPDATE blockouts
            SET start = start + (${intervalText})::interval,
                "end" = "end" + (${intervalText})::interval
            WHERE clinic_id = ${clinic.id}
          `;
          await tx.clinic.update({
            where: { id: clinic.id },
            data: { lastLoginAt: now },
          });
        },
        { client, timeoutMs: 60_000 },
      );

      shiftedClinics++;
      console.log(`${clinic.name}: shifted ${agg._count._all} appointments by ${deltaDays} day(s).`);
    }

    if (shiftedClinics === 0) {
      console.log("Demo data dates are already current.");
    }
  } catch (err) {
    console.error(formatDemoError(err, errCtx));
    process.exitCode = 1;
  } finally {
    await client.$disconnect();
  }
}

main();
