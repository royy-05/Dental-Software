import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { smtpStatus } from "@/server/messaging/email";
import { platformSettings } from "@/server/services/notify";

const JOB_CATALOG = [
  { jobName: "deliver-messages", schedule: "Every 1 minute", description: "Sweep due scheduled or queued clinic notifications" },
  { jobName: "send-email", schedule: "Immediate + retries (4x)", description: "Deliver queued transactional and platform emails via SMTP or console" },
  { jobName: "expire-holds", schedule: "Every 1 minute", description: "Release expired slot holds" },
  { jobName: "retention-purge", schedule: "Daily at 03:00 UTC", description: "Purge clinic records older than retention window and clinics deleted over 30 days ago" },
];

export const GET = handler(
  { summary: "System health: SMTP status, pg-boss queues, job runs, retention purge and platform settings", access: { kind: "platform", permission: "system:read" } },
  async () =>
    withPlatform(async (tx) => {
      const [settings, jobRuns, emailCounts, pendingDeletes] = await Promise.all([
        platformSettings(tx),
        tx.jobRun.findMany({ orderBy: { lastRunAt: "desc" } }),
        tx.emailLog.groupBy({ by: ["status"], _count: true }),
        tx.clinic.count({ where: { deletedAt: { lt: new Date(Date.now() - 30 * 86_400_000) } } }),
      ]);

      let queueStats = { pending: 0, active: 0, failed: 0, available: true };
      try {
        const rows = await tx.$queryRaw<{ state: string; c: bigint }[]>`
          SELECT state, count(*) AS c FROM pgboss.job GROUP BY state
        `;
        for (const r of rows) {
          const count = Number(r.c);
          if (r.state === "created" || r.state === "retry") queueStats.pending += count;
          if (r.state === "active") queueStats.active += count;
          if (r.state === "failed") queueStats.failed += count;
        }
      } catch {
        queueStats = { pending: 0, active: 0, failed: 0, available: false };
      }

      const runByName = new Map(jobRuns.map((r) => [r.jobName, r]));
      const jobs = JOB_CATALOG.map((j) => {
        const run = runByName.get(j.jobName);
        return {
          jobName: j.jobName,
          schedule: j.schedule,
          description: j.description,
          lastRunAt: run?.lastRunAt.toISOString() ?? null,
          lastStatus: run?.lastStatus ?? "never_run",
          lastResult: run?.lastResult ?? "",
        };
      });

      const emailQueue = {
        queued: emailCounts.find((e) => e.status === "queued")?._count ?? 0,
        sent: emailCounts.find((e) => e.status === "sent")?._count ?? 0,
        failed: emailCounts.find((e) => e.status === "failed")?._count ?? 0,
      };

      return {
        smtp: smtpStatus(),
        queue: queueStats,
        emailQueue,
        jobs,
        retention: {
          purgeDelayDays: 30,
          clinicsDueForPurge: pendingDeletes,
          defaultRetentionDays: (settings as { dataRetentionDays?: number } | undefined)?.dataRetentionDays ?? 2555,
        },
        settings,
        environment: {
          nodeEnv: process.env.NODE_ENV ?? "development",
          appVersion: process.env.APP_VERSION ?? "0.1.0",
          backupNote:
            "Managed PostgreSQL backups should run outside the web app via daily snapshots or pg_dump with encrypted off-site storage. Test restores regularly.",
        },
      };
    }),
);
