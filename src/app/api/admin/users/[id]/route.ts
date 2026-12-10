import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { badRequest, notFound } from "@/server/errors";
import { revokeAllSessions } from "@/server/auth/login";
import { zId, zName } from "@/lib/schemas";

const patchSchema = z.object({
  name: zName().optional(),
  platformRole: z.enum(["super_admin", "support_agent", "billing_admin"]).optional(),
  active: z.boolean().optional(),
});

export const PATCH = handler(
  {
    summary: "Update a platform user role, active status or name (guarded + re-authenticated)",
    access: { kind: "platform", permission: "users:write" },
    requireReauth: true,
    params: z.object({ id: zId }),
    body: patchSchema,
  },
  async ({ params, body, actor, auth }) =>
    withPlatform(async (tx) => {
      const u = await tx.user.findUnique({ where: { id: params.id } });
      if (!u || !u.platformRole) throw notFound("Platform user");

      if (u.id === auth.userId && body.active === false) {
        throw badRequest("You cannot deactivate your own account.");
      }
      if (u.id === auth.userId && body.platformRole && body.platformRole !== u.platformRole) {
        throw badRequest("You cannot change your own role.");
      }

      const willDemote = body.platformRole !== undefined && body.platformRole !== "super_admin";
      const willDeactivate = body.active === false;
      if (u.platformRole === "super_admin" && u.active && (willDemote || willDeactivate)) {
        const otherAdmins = await tx.user.count({
          where: { id: { not: u.id }, platformRole: "super_admin", active: true },
        });
        if (otherAdmins < 1) {
          throw badRequest("The last active Super Admin cannot be demoted or deactivated.");
        }
      }

      const row = await tx.user.update({
        where: { id: u.id },
        data: {
          name: body.name,
          platformRole: body.platformRole,
          active: body.active,
        },
      });

      const roleChanged = body.platformRole !== undefined && body.platformRole !== u.platformRole;
      const deactivated = body.active === false;
      if (roleChanged || deactivated) {
        await revokeAllSessions(u.id);
      }

      await audit(tx, actor, {
        action: deactivated
          ? "Deactivated platform user"
          : body.active === true
            ? "Reactivated platform user"
            : roleChanged
              ? `Changed role to ${row.platformRole}`
              : "Updated platform user",
        category: "user",
        target: `${u.name} (${u.email})`,
        before: { name: u.name, platformRole: u.platformRole, active: u.active },
        after: { name: row.name, platformRole: row.platformRole, active: row.active },
      });

      return {
        id: row.id,
        name: row.name,
        email: row.email,
        platformRole: row.platformRole,
        active: row.active,
        twoFactor: row.twoFactor,
        forceTwoFactor: row.forceTwoFactor,
        failedLogins: row.failedLogins,
        lockedUntil: row.lockedUntil?.toISOString() ?? null,
        lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
      };
    }),
);
