import { PgBoss } from "pg-boss";
import { normalizeDbUrl } from "../db";
import { log } from "../log";
import type { QueuedJob } from "../services/notify";

/**
 * pg-boss job queue.
 * Queues:
 *   send-email             { emailLogId }    deliver platform/admin transactional emails
 *   send-message           { messageId }     deliver clinic booking delivery-log emails
 *   hourly-tick            {}                cron: holds purge, daily summaries, retention purge, sweeps
 *   purge-deleted-clinics  {}                cron: hard-purge clinics soft-deleted over 30 days ago
 */
export const QUEUES = {
  sendEmail: "send-email",
  sendMessage: "send-message",
  hourlyTick: "hourly-tick",
  purgeDeletedClinics: "purge-deleted-clinics",
} as const;

const globalForBoss = globalThis as unknown as {
  __kiviBoss?: PgBoss | null;
  __kiviBossStarting?: Promise<PgBoss | null> | null;
};

export function newBoss(opts: { connectionString: string; migrate: boolean; supervise?: boolean }): PgBoss {
  return new PgBoss({
    connectionString: opts.connectionString,
    schema: "pgboss",
    migrate: opts.migrate,
    supervise: opts.supervise ?? opts.migrate,
    max: 3,
  });
}

export async function getBoss(): Promise<PgBoss | null> {
  if (globalForBoss.__kiviBoss) return globalForBoss.__kiviBoss;
  if (!globalForBoss.__kiviBossStarting) {
    globalForBoss.__kiviBossStarting = (async () => {
      try {
        const b = newBoss({ connectionString: normalizeDbUrl(process.env.DATABASE_URL)!, migrate: false, supervise: false });
        b.on("error", (e: Error) => log.error("pg-boss error", { error: e.message }));
        await b.start();
        globalForBoss.__kiviBoss = b;
        return b;
      } catch (e) {
        log.warn("Job queue unavailable; the worker sweep will deliver queued messages", { error: e instanceof Error ? e.message : String(e) });
        globalForBoss.__kiviBossStarting = null;
        return null;
      }
    })();
  }
  return globalForBoss.__kiviBossStarting;
}

export async function enqueueMessages(jobs: QueuedJob[]): Promise<void> {
  if (!jobs.length) return;
  const b = await getBoss();
  if (!b) return;
  for (const j of jobs) {
    try {
      await b.send(
        QUEUES.sendMessage,
        { messageId: j.messageId },
        { singletonKey: j.messageId, retryLimit: 3, retryBackoff: true, startAfter: j.startAfter, expireInSeconds: 120 },
      );
    } catch (e) {
      log.warn("Could not enqueue message job", { messageId: j.messageId, error: e instanceof Error ? e.message : String(e) });
    }
  }
}

export async function stopBoss() {
  if (globalForBoss.__kiviBoss) {
    await globalForBoss.__kiviBoss.stop({ graceful: true, timeout: 5000 });
    globalForBoss.__kiviBoss = null;
    globalForBoss.__kiviBossStarting = null;
  }
}
