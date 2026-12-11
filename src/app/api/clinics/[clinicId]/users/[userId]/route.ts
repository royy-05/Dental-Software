import { z } from "zod";
import { handler, idParams } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { badRequest, forbidden, notFound } from "@/server/errors";
import { revokeAllSessions } from "@/server/auth/login";
import { can } from "@/lib/permissions";
import { zClinicRole } from "@/lib/schemas";

const params = idParams("userId");

export const PATCH = handler(
  {
    summary: "Change a clinic member role or activate/deactivate access (last active owner protected)",
    access: { kind: "clinic", permission: "users:manage" },
    params,
    body: z.object({ role: zClinicRole.optional(), active: z.boolean().optional() }),
  },
  async ({ clinicId, params, body, actor, role, auth }) =>
    withPlatform(async (tx) => {
      const m = await tx.membership.findUnique({ where: { userId_clinicId: { userId: params.userId, clinicId } }, include: { user: true } });
      if (!m) throw notFound("Team member");
      if (m.userId === auth.userId) throw badRequest("You cannot change your own role or active status.");

      const touchesOwner = m.role === "clinic_owner" || body.role === "clinic_owner";
      if (touchesOwner && !can(role, "users:remove_owner")) {
        throw forbidden("Only a clinic owner can modify an owner role.");
      }

      const willDemoteOwner = m.role === "clinic_owner" && body.role && body.role !== "clinic_owner";
      const willDeactivateOwner = m.role === "clinic_owner" && m.status === "active" && body.active === false;
      if (willDemoteOwner || willDeactivateOwner) {
        const otherActiveOwners = await tx.membership.count({
          where: { clinicId, userId: { not: m.userId }, role: "clinic_owner", status: "active", user: { active: true } },
        });
        if (otherActiveOwners < 1) {
          throw badRequest("A clinic must always keep at least one active owner.");
        }
      }

      const beforeSnap = { role: m.role, membershipStatus: m.status };

      if (body.role && body.role !== m.role) {
        await tx.membership.update({ where: { id: m.id }, data: { role: body.role } });
        await revokeAllSessions(m.userId);
      }
      if (body.active !== undefined) {
        const nextStatus = body.active ? "active" : "inactive";
        await tx.membership.update({ where: { id: m.id }, data: { status: nextStatus } });
        if (!body.active) await revokeAllSessions(m.userId);
      }

      const updated = await tx.membership.findUniqueOrThrow({ where: { id: m.id } });
      await audit(tx, actor, {
        action: body.active === false ? "Deactivated clinic team member" : body.active === true ? "Reactivated clinic team member" : `Changed clinic member role to ${updated.role}`,
        category: "user",
        target: m.user.email,
        clinicId,
        before: beforeSnap,
        after: { role: updated.role, membershipStatus: updated.status },
      });

      return { ok: true };
    }),
);

export const DELETE = handler(
  { summary: "Remove a team member from this clinic (last active owner protected)", access: { kind: "clinic", permission: "users:manage" }, params },
  async ({ clinicId, params, actor, role, auth }) =>
    withPlatform(async (tx) => {
      const m = await tx.membership.findUnique({ where: { userId_clinicId: { userId: params.userId, clinicId } }, include: { user: true } });
      if (!m) throw notFound("Team member");
      if (m.userId === auth.userId) throw badRequest("You cannot remove yourself.");
      if (m.role === "clinic_owner" && !can(role, "users:remove_owner")) {
        throw forbidden("Only a clinic owner can remove an owner.");
      }
      if (m.role === "clinic_owner" && m.status === "active") {
        const otherActiveOwners = await tx.membership.count({
          where: { clinicId, userId: { not: m.userId }, role: "clinic_owner", status: "active", user: { active: true } },
        });
        if (otherActiveOwners < 1) {
          throw badRequest("The last active clinic owner cannot be removed.");
        }
      }
      await tx.membership.delete({ where: { id: m.id } });
      await revokeAllSessions(m.userId);
      await audit(tx, actor, {
        action: "Removed user from clinic team",
        category: "user",
        target: m.user.email,
        clinicId,
        before: { role: m.role },
      });
      return { ok: true };
    }),
);
