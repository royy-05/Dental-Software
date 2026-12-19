import { createPrismaClient, withPlatform } from "../src/server/db";
import { assertDemoEnvGuards } from "../src/server/demo/guards";

/**
 * Shifts all demo dates so the appointment window stays centered relative to today
 * (~60 days behind and ~30 days ahead). Only touches rows belonging to isDemo=true clinics.
 */
async function main() {
  const { dbUrl } = assertDemoEnvGuards({ requirePassword: false });
  const client = createPrismaClient(dbUrl);

  try {
    const demoClinics = await client.clinic.findMany({
      where: { isDemo: true },
      select: { id: true, name: true },
    });

    if (demoClinics.length === 0) {
      console.log("No demo clinics found. Run npm run demo:seed first.");
      return;
    }

    const clinicIds = demoClinics.map((c) => c.id);
    const agg = await client.appointment.aggregate({
      where: { clinicId: { in: clinicIds } },
      _min: { start: true },
      _max: { start: true },
      _count: { _all: true },
    });

    if (!agg._min.start || !agg._max.start || agg._count._all === 0) {
      console.log("No demo appointments found to shift.");
      return;
    }

    const now = new Date();
    const targetMid = new Date(now.getTime() - 15 * 86_400_000);
    const currentMid = new Date((agg._min.start.getTime() + agg._max.start.getTime()) / 2);
    const deltaDays = Math.round((targetMid.getTime() - currentMid.getTime()) / 86_400_000);

    if (deltaDays === 0) {
      console.log("Demo data dates are already current (0 days shift needed).");
      return;
    }

    const intervalText = `${deltaDays} days`;

    await withPlatform(
      async (tx) => {
        await tx.$executeRaw`
          UPDATE appointments
          SET start = start + (${intervalText})::interval,
              "end" = "end" + (${intervalText})::interval,
              created_at = created_at + (${intervalText})::interval,
              consent_at = CASE WHEN consent_at IS NOT NULL THEN consent_at + (${intervalText})::interval ELSE NULL END
          WHERE clinic_id = ANY(${clinicIds}::text[])
        `;
        await tx.$executeRaw`
          UPDATE status_history SET at = at + (${intervalText})::interval
          WHERE clinic_id = ANY(${clinicIds}::text[])
        `;
        await tx.$executeRaw`
          UPDATE appointment_notes SET at = at + (${intervalText})::interval
          WHERE clinic_id = ANY(${clinicIds}::text[])
        `;
        await tx.$executeRaw`
          UPDATE consent_records SET at = at + (${intervalText})::interval
          WHERE clinic_id = ANY(${clinicIds}::text[])
        `;
        await tx.$executeRaw`
          UPDATE widget_sessions SET at = at + (${intervalText})::interval
          WHERE clinic_id = ANY(${clinicIds}::text[])
        `;
        await tx.$executeRaw`
          UPDATE widget_events SET at = at + (${intervalText})::interval
          WHERE clinic_id = ANY(${clinicIds}::text[])
        `;
        await tx.$executeRaw`
          UPDATE message_logs
          SET created_at = created_at + (${intervalText})::interval,
              sent_at = CASE WHEN sent_at IS NOT NULL THEN sent_at + (${intervalText})::interval ELSE NULL END,
              scheduled_for = CASE WHEN scheduled_for IS NOT NULL THEN scheduled_for + (${intervalText})::interval ELSE NULL END
          WHERE clinic_id = ANY(${clinicIds}::text[])
        `;
        await tx.$executeRaw`
          UPDATE email_logs
          SET created_at = created_at + (${intervalText})::interval,
              sent_at = CASE WHEN sent_at IS NOT NULL THEN sent_at + (${intervalText})::interval ELSE NULL END
          WHERE clinic_id = ANY(${clinicIds}::text[])
             OR lower("to") LIKE '%@demo.kivihealth.test'
        `;
        await tx.$executeRaw`
          UPDATE tickets
          SET created_at = created_at + (${intervalText})::interval,
              first_response_at = CASE WHEN first_response_at IS NOT NULL THEN first_response_at + (${intervalText})::interval ELSE NULL END
          WHERE clinic_id = ANY(${clinicIds}::text[])
        `;
        await tx.$executeRaw`
          UPDATE ticket_messages SET at = at + (${intervalText})::interval
          WHERE clinic_id = ANY(${clinicIds}::text[])
        `;
        await tx.$executeRaw`
          UPDATE invoices
          SET issued_at = issued_at + (${intervalText})::interval,
              due_at = due_at + (${intervalText})::interval,
              paid_at = CASE WHEN paid_at IS NOT NULL THEN paid_at + (${intervalText})::interval ELSE NULL END
          WHERE clinic_id = ANY(${clinicIds}::text[])
        `;
        await tx.$executeRaw`
          UPDATE holidays SET date = (date + (${intervalText})::interval)::date
          WHERE clinic_id = ANY(${clinicIds}::text[])
        `;
        await tx.$executeRaw`
          UPDATE provider_time_off
          SET start = (start + (${intervalText})::interval)::date,
              "end" = ("end" + (${intervalText})::interval)::date
          WHERE clinic_id = ANY(${clinicIds}::text[])
        `;
        await tx.$executeRaw`
          UPDATE blockouts
          SET start = start + (${intervalText})::interval,
              "end" = "end" + (${intervalText})::interval
          WHERE clinic_id = ANY(${clinicIds}::text[])
        `;
        await tx.clinic.updateMany({
          where: { id: { in: clinicIds }, lastLoginAt: { not: null } },
          data: { lastLoginAt: now },
        });
      },
      { client, timeoutMs: 60_000 },
    );

    console.log(`Shifted demo data by ${deltaDays} day(s) across ${demoClinics.length} demo clinic(s) (${agg._count._all} appointments).`);
  } finally {
    await client.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
