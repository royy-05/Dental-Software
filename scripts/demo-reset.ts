import { createPrismaClient, withPlatform } from "../src/server/db";
import { assertDemoEnvGuards } from "../src/server/demo/guards";
import { DEMO_DOMAIN, DEMO_GROUP_ID } from "../src/server/demo/data";

/**
 * Deletes ONLY demo rows (isDemo=true clinics with cascades, isDemo=true users,
 * demo_* plans/libraries/templates, and widget/email records tied to demo clinics).
 * Prints counts before deleting and requires --yes to execute.
 */
async function main() {
  const { dbUrl } = assertDemoEnvGuards({ requirePassword: false });
  const confirmed = process.argv.includes("--yes");
  const client = createPrismaClient(dbUrl);

  try {
    const demoClinics = await client.clinic.findMany({
      where: { isDemo: true },
      select: { id: true },
    });
    const clinicIds = demoClinics.map((c) => c.id);

    const [
      userCount,
      patientCount,
      appointmentCount,
      ticketCount,
      invoiceCount,
      widgetSessionCount,
      widgetEventCount,
      messageLogCount,
      emailLogCount,
      demoPlanCount,
      demoLibReasonCount,
      demoCarrierCount,
      demoTemplateCount,
      nonDemoInGroup,
    ] = await Promise.all([
      client.user.count({ where: { isDemo: true } }),
      clinicIds.length ? client.patient.count({ where: { clinicId: { in: clinicIds } } }) : 0,
      clinicIds.length ? client.appointment.count({ where: { clinicId: { in: clinicIds } } }) : 0,
      clinicIds.length ? client.ticket.count({ where: { clinicId: { in: clinicIds } } }) : 0,
      clinicIds.length ? client.invoice.count({ where: { clinicId: { in: clinicIds } } }) : 0,
      clinicIds.length ? client.widgetSession.count({ where: { clinicId: { in: clinicIds } } }) : 0,
      clinicIds.length ? client.widgetEvent.count({ where: { clinicId: { in: clinicIds } } }) : 0,
      clinicIds.length ? client.messageLog.count({ where: { clinicId: { in: clinicIds } } }) : 0,
      client.emailLog.count({
        where: {
          OR: [
            ...(clinicIds.length ? [{ clinicId: { in: clinicIds } }] : []),
            { to: { endsWith: `@${DEMO_DOMAIN}` } },
          ],
        },
      }),
      client.plan.count({ where: { id: { startsWith: "demo_" } } }),
      client.libraryReason.count({ where: { id: { startsWith: "demo_" } } }),
      client.insuranceCarrier.count({ where: { id: { startsWith: "demo_" } } }),
      client.messageTemplate.count({ where: { id: { startsWith: "demo_tpl_" } } }),
      client.clinic.count({ where: { groupId: DEMO_GROUP_ID, isDemo: false } }),
    ]);

    console.log("Demo rows found:");
    console.log(`  clinics:          ${clinicIds.length}`);
    console.log(`  users:            ${userCount}`);
    console.log(`  patients:         ${patientCount}`);
    console.log(`  appointments:     ${appointmentCount}`);
    console.log(`  tickets:          ${ticketCount}`);
    console.log(`  invoices:         ${invoiceCount}`);
    console.log(`  widget_sessions:  ${widgetSessionCount}`);
    console.log(`  widget_events:    ${widgetEventCount}`);
    console.log(`  message_logs:     ${messageLogCount}`);
    console.log(`  email_logs:       ${emailLogCount}`);
    console.log(`  demo plans:       ${demoPlanCount}`);
    console.log(`  library_reasons:  ${demoLibReasonCount}`);
    console.log(`  carriers:         ${demoCarrierCount}`);
    console.log(`  global templates: ${demoTemplateCount}`);
    console.log(`  demo group safe:  ${nonDemoInGroup === 0 ? "yes" : "no (non-demo clinic linked)"}`);

    if (!confirmed) {
      console.log("\nDry run only. Re-run with --yes to delete these demo rows.");
      return;
    }

    await withPlatform(
      async (tx) => {
        if (clinicIds.length) {
          await tx.widgetEvent.deleteMany({ where: { clinicId: { in: clinicIds } } });
          await tx.widgetSession.deleteMany({ where: { clinicId: { in: clinicIds } } });
          await tx.clinic.deleteMany({ where: { id: { in: clinicIds }, isDemo: true } });
        }
        await tx.emailLog.deleteMany({
          where: {
            OR: [
              ...(clinicIds.length ? [{ clinicId: { in: clinicIds } }] : []),
              { to: { endsWith: `@${DEMO_DOMAIN}` } },
            ],
          },
        });
        await tx.user.deleteMany({ where: { isDemo: true } });
        if (nonDemoInGroup === 0) {
          await tx.clinicGroup.deleteMany({ where: { id: DEMO_GROUP_ID } });
        }
        await tx.libraryReason.deleteMany({ where: { id: { startsWith: "demo_" } } });
        await tx.insuranceCarrier.deleteMany({ where: { id: { startsWith: "demo_" } } });
        await tx.messageTemplate.deleteMany({ where: { id: { startsWith: "demo_tpl_" } } });
        await tx.plan.deleteMany({ where: { id: { startsWith: "demo_" } } });
      },
      { client, timeoutMs: 60_000 },
    );

    console.log("\nDemo reset complete. Only demo rows were deleted.");
  } finally {
    await client.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
