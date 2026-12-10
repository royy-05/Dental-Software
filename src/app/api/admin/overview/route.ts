import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { can } from "@/lib/permissions";
import { smtpStatus } from "@/server/messaging/email";
import { toAudit } from "@/server/mappers";

export const GET = handler(
  { summary: "Admin overview: real clinic/user/invite/email counts, recent audit events, setup checklist", access: { kind: "platform", permission: "clinics:read" } },
  async ({ auth, role }) =>
    withPlatform(async (tx) => {
      const now = new Date();
      const yesterday = new Date(now.getTime() - 86_400_000);

      const [
        clinicRows,
        activePlatformUsers,
        lockedUsers,
        pendingInvites,
        queuedEmails,
        failedEmails24h,
        sentEmails24h,
        currentUser,
        recentAuditRows,
      ] = await Promise.all([
        tx.clinic.findMany({ select: { id: true, status: true, deletedAt: true } }),
        tx.user.count({ where: { platformRole: { not: null }, active: true } }),
        tx.user.count({ where: { platformRole: { not: null }, lockedUntil: { gt: now } } }),
        tx.invite.count({ where: { acceptedAt: null, revokedAt: null, expiresAt: { gt: now } } }),
        tx.emailLog.count({ where: { status: "queued" } }),
        tx.emailLog.count({ where: { status: "failed", createdAt: { gte: yesterday } } }),
        tx.emailLog.count({ where: { status: "sent", sentAt: { gte: yesterday } } }),
        tx.user.findUnique({ where: { id: auth.userId }, select: { twoFactor: true } }),
        can(role, "audit:read")
          ? tx.auditLog.findMany({ orderBy: { at: "desc" }, take: 10 })
          : Promise.resolve([]),
      ]);

      const live = clinicRows.filter((c) => !c.deletedAt);
      const countStatus = (s: string) => live.filter((c) => c.status === s).length;
      const smtp = smtpStatus();

      return {
        clinics: {
          total: live.length,
          active: countStatus("active"),
          trial: countStatus("trial"),
          paused: countStatus("paused"),
          suspended: countStatus("suspended"),
          churned: countStatus("churned"),
          softDeleted: clinicRows.length - live.length,
        },
        users: {
          platformActive: activePlatformUsers,
          locked: lockedUsers,
          pendingInvites,
        },
        emails: {
          queued: queuedEmails,
          failedLast24h: failedEmails24h,
          sentLast24h: sentEmails24h,
          smtpConfigured: smtp.configured,
        },
        setupChecklist: {
          smtpConfigured: smtp.configured,
          twoFactorEnabled: !!currentUser?.twoFactor,
          firstClinicRegistered: live.length > 0,
        },
        recentAudit: recentAuditRows.map(toAudit),
      };
    }),
);
