import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform, withTenant } from "@/server/db";
import { forbidden } from "@/server/errors";
import { toUser } from "@/server/mappers";
import { createClinicStaffInvite } from "@/server/auth/accounts";
import { dispatchEmailJobs } from "@/server/messaging/templates";
import { can } from "@/lib/permissions";
import { zClinicRole, zEmail, zName } from "@/lib/schemas";

export const GET = handler(
  { summary: "Clinic team members and pending 7-day invitations", access: { kind: "clinic", permission: "users:manage" } },
  async ({ clinicId }) =>
    withPlatform(async (tx) => {
      const [rows, inviteRows] = await Promise.all([
        tx.membership.findMany({
          where: { clinicId },
          include: { user: { include: { memberships: true } } },
          orderBy: { createdAt: "asc" },
        }),
        tx.invite.findMany({
          where: { clinicId, kind: { in: ["clinic_owner", "clinic_staff"] }, acceptedAt: null, revokedAt: null },
          orderBy: { createdAt: "desc" },
        }),
      ]);

      return {
        members: rows.map((m) => ({
          ...toUser(m.user),
          role: m.role,
          membershipStatus: m.status,
          membershipId: m.id,
        })),
        invites: inviteRows.map((inv) => ({
          id: inv.id,
          email: inv.email,
          name: inv.name,
          role: inv.role,
          invitedByName: inv.invitedByName,
          expiresAt: inv.expiresAt.toISOString(),
          expired: inv.expiresAt.getTime() < Date.now(),
          createdAt: inv.createdAt.toISOString(),
        })),
      };
    }),
);

export const POST = handler(
  {
    summary: "Invite a clinic team member by email with 7-day single-use link",
    access: { kind: "clinic", permission: "users:manage" },
    body: z.object({ name: zName(), email: zEmail, role: zClinicRole }),
  },
  async ({ clinicId, body, actor, role }) => {
    if (body.role === "clinic_owner" && !can(role, "users:remove_owner")) {
      throw forbidden("Only a clinic owner can invite another owner.");
    }
    const clinic = await withTenant(clinicId, (tx) => tx.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { name: true } }));
    const out = await withPlatform((tx) => createClinicStaffInvite(tx, actor, { clinicId, clinicName: clinic.name, ...body }));
    await dispatchEmailJobs([out.emailLogId]);
    return { ok: true, inviteId: out.inviteId };
  },
);
