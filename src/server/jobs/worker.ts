import type { Job } from "pg-boss";
import { newBoss, QUEUES } from "./queue";
import { deliverEmailLog, deliverMessage, hourlyTick, recordJobRun } from "./deliver";
import { purgeDeletedClinics } from "./retention";
import { env, isTestMode } from "../env";
import { log } from "../log";
import { normalizeDbUrl, prisma } from "../db";

/**
 * Background worker: `npm run worker`.
 * Processes queued emails, clinic notifications, hourly maintenance, and 30-day clinic purge.
 */
async function main() {
  const config = env();
  if (isTestMode()) {
    log.warn("TEST_MODE is enabled: 2FA enforcement, lockouts, re-auth, and strict rate limits are relaxed. Set TEST_MODE=false before real clinics.");
  }
  const boss = newBoss({ connectionString: normalizeDbUrl(config.DATABASE_URL)!, migrate: false, supervise: false });
  boss.on("error", (e: Error) => log.error("pg-boss error", { error: e.message }));
  await boss.start();

  await boss.work<{ emailLogId: string }>(QUEUES.sendEmail, { batchSize: 5, pollingIntervalSeconds: 2 }, async (jobs: Job<{ emailLogId: string }>[]) => {
    for (const job of jobs) {
      const outcome = await deliverEmailLog(job.data.emailLogId);
      log.info("Email job", { emailLogId: job.data.emailLogId, outcome });
      if (outcome === "failed") throw new Error(`Email delivery failed for ${job.data.emailLogId}`);
    }
  });

  await boss.work<{ messageId: string }>(QUEUES.sendMessage, { batchSize: 5, pollingIntervalSeconds: 2 }, async (jobs: Job<{ messageId: string }>[]) => {
    for (const job of jobs) {
      const outcome = await deliverMessage(job.data.messageId);
      log.info("Message job", { messageId: job.data.messageId, outcome });
      if (outcome === "failed") throw new Error(`Delivery failed for ${job.data.messageId}`);
    }
  });

  await boss.work(QUEUES.hourlyTick, { pollingIntervalSeconds: 30 }, async () => {
    const r = await hourlyTick();
    log.info("Hourly tick", r as unknown as Record<string, unknown>);
  });

  await boss.work(QUEUES.purgeDeletedClinics, { pollingIntervalSeconds: 60 }, async () => {
    try {
      const r = await purgeDeletedClinics();
      await recordJobRun(QUEUES.purgeDeletedClinics, "15 3 * * * UTC", "success", JSON.stringify(r));
      log.info("Purge deleted clinics", r as unknown as Record<string, unknown>);
    } catch (e) {
      await recordJobRun(QUEUES.purgeDeletedClinics, "15 3 * * * UTC", "failed", e instanceof Error ? e.message : String(e));
      throw e;
    }
  });

  const sweep = setInterval(() => hourlyTick().catch((e) => log.error("Tick failed", { error: String(e) })), 60_000);
  await hourlyTick();
  log.info("Worker started", { queues: Object.values(QUEUES) });

  const stop = async () => {
    clearInterval(sweep);
    await boss.stop({ graceful: true, timeout: 10_000 });
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
