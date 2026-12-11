import { handler, idParams } from "@/server/http";
import { withPlatform, withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { notFound } from "@/server/errors";
import { resendInviteById, revokeInviteById } from "@/server/auth/accounts";
import { dispatchEmailJobs } from "@/server/messaging/templates";

export const POST = handler(
  { summary: "Resend a clinic team invite email", access: { kind: "clinic", permission: "users:manage" }, params: idParams("inviteId") },
  async ({ clinicId, params, actor, auth }) => {
    const res = await withPlatform(async (ptx) => {
      const existing = await ptx.invite.findUnique({ where: { id: params.inviteId } });
      if (!existing || existing.clinicId !== clinicId) throw notFound("Invite");
      return resendInviteById(ptx, params.inviteId, { userId: auth.userId, name: actor.name, email: auth.email });
    });
    await withTenant(clinicId, (tx) =>
      audit(tx, actor, { action: `Resent invite for ${res.email}`, category: "user", target: res.email, clinicId }),
    );
    await dispatchEmailJobs([res.emailLogId]);
    return { ok: true, id: res.inviteId, expiresAt: res.expiresAt.toISOString() };
  },
);

export const DELETE = handler(
  { summary: "Revoke a pending clinic team invite", access: { kind: "clinic", permission: "users:manage" }, params: idParams("inviteId") },
  async ({ clinicId, params, actor }) => {
    const email = await withPlatform(async (ptx) => {
      const existing = await ptx.invite.findUnique({ where: { id: params.inviteId } });
      if (!existing || existing.clinicId !== clinicId) throw notFound("Invite");
      await revokeInviteById(ptx, params.inviteId);
      return existing.email;
    });
    await withTenant(clinicId, (tx) =>
      audit(tx, actor, { action: `Revoked invite for ${email}`, category: "user", target: email, clinicId }),
    );
    return { ok: true };
  },
);
