import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { createPlatformInvite } from "@/server/auth/accounts";
import { dispatchEmailJobs } from "@/server/messaging/templates";
import { PLATFORM_PERMISSION_META, PERMISSIONS } from "@/lib/permissions";
import { zEmail, zName } from "@/lib/schemas";

export const GET = handler(
  { summary: "Platform team users, pending invites, lockout state and roles matrix", access: { kind: "platform", permission: "users:read" } },
  async () =>
    withPlatform(async (tx) => {
      const [userRows, inviteRows] = await Promise.all([
        tx.user.findMany({
          where: { platformRole: { not: null } },
          orderBy: [{ createdAt: "asc" }],
        }),
        tx.invite.findMany({
          where: { kind: "platform", acceptedAt: null, revokedAt: null },
          orderBy: { createdAt: "desc" },
        }),
      ]);

      const users = userRows.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        platformRole: u.platformRole,
        active: u.active,
        twoFactor: u.twoFactor,
        forceTwoFactor: u.forceTwoFactor,
        failedLogins: u.failedLogins,
        lockedUntil: u.lockedUntil?.toISOString() ?? null,
        lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
        createdAt: u.createdAt.toISOString(),
      }));

      const invites = inviteRows.map((inv) => ({
        id: inv.id,
        email: inv.email,
        name: inv.name,
        role: inv.role,
        invitedByName: inv.invitedByName,
        expiresAt: inv.expiresAt.toISOString(),
        createdAt: inv.createdAt.toISOString(),
        expired: inv.expiresAt.getTime() < Date.now(),
      }));

      const matrix = {
        roles: ["super_admin", "support_agent", "billing_admin"] as const,
        permissions: PLATFORM_PERMISSION_META,
        grants: {
          super_admin: PERMISSIONS.super_admin,
          support_agent: PERMISSIONS.support_agent,
          billing_admin: PERMISSIONS.billing_admin,
        },
      };

      return { users, invites, matrix };
    }),
);

const inviteBody = z.object({
  name: zName(),
  email: zEmail,
  role: z.enum(["super_admin", "support_agent", "billing_admin"]),
});

export const POST = handler(
  { summary: "Invite a platform user by email with a 7-day single-use link", access: { kind: "platform", permission: "users:write" }, body: inviteBody },
  async ({ body, actor }) => {
    const out = await withPlatform((tx) => createPlatformInvite(tx, actor, body));
    await dispatchEmailJobs([out.emailLogId]);
    return { ok: true, inviteId: out.inviteId };
  },
);
