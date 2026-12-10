import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { conflict, forbidden, notFound } from "@/server/errors";
import { json, toAudit, toClinic, toPlan, toUser } from "@/server/mappers";
import { resolveFeatures } from "@/server/services/clinic";
import { slugTaken } from "@/server/services/admin";
import { createClinicOwnerInvite, resendInviteById, revokeInviteById } from "@/server/auth/accounts";
import { dispatchEmailJobs } from "@/server/messaging/templates";
import { can } from "@/lib/permissions";
import { zClinicAdminPatch, zId } from "@/lib/schemas";

const params = z.object({ id: zId });
const include = { holidays: true, blockouts: true, featureFlags: true, plan: true } as const;

const patchBody = zClinicAdminPatch.extend({
  country: z.string().trim().min(1).max(80),
  currency: z.string().trim().min(3).max(10),
}).partial();

export const GET = handler(
  { summary: "Clinic detail: clinic, plan, pending owner invite, staff users, audit trail", access: { kind: "platform", permission: "clinics:read" }, params },
  async ({ params, role }) =>
    withPlatform(async (tx) => {
      const row = await tx.clinic.findUnique({ where: { id: params.id }, include });
      if (!row) throw notFound("Clinic");
      const clinic = toClinic(row);
      const plan = toPlan(row.plan);
      const [members, invites, auditRows] = await Promise.all([
        tx.membership.findMany({ where: { clinicId: row.id }, include: { user: { include: { memberships: true } } } }),
        tx.invite.findMany({ where: { clinicId: row.id, kind: "clinic_owner" }, orderBy: { createdAt: "desc" }, take: 5 }),
        can(role, "audit:read")
          ? tx.auditLog.findMany({ where: { clinicId: row.id }, orderBy: { at: "desc" }, take: 50 })
          : Promise.resolve([]),
      ]);
      return {
        clinic,
        plan,
        features: resolveFeatures(clinic, plan),
        users: members.map((m) => ({ ...toUser(m.user), role: m.role })),
        invites: invites.map((i) => ({
          id: i.id,
          email: i.email,
          name: i.name,
          invitedByName: i.invitedByName,
          expiresAt: i.expiresAt.toISOString(),
          acceptedAt: i.acceptedAt?.toISOString() ?? null,
          revokedAt: i.revokedAt?.toISOString() ?? null,
          createdAt: i.createdAt.toISOString(),
        })),
        auditTrail: auditRows.map(toAudit),
      };
    }),
);

export const PATCH = handler(
  { summary: "Update clinic details, suspend/reactivate, group, or plan", access: { kind: "platform", permission: "clinics:write" }, params, body: patchBody },
  async ({ params, body, actor, role }) =>
    withPlatform(async (tx) => {
      const current = await tx.clinic.findUnique({ where: { id: params.id }, include });
      if (!current) throw notFound("Clinic");

      const data: Record<string, unknown> = {};
      const beforeSnap: Record<string, unknown> = {};
      const afterSnap: Record<string, unknown> = {};
      const changed: string[] = [];

      for (const [k, v] of Object.entries(body)) {
        if (v === undefined) continue;
        if (k === "featureOverrides") {
          if (!can(role, "flags:write")) throw forbidden();
          for (const [key, enabled] of Object.entries(v as Record<string, boolean | null>)) {
            if (enabled === null) await tx.featureFlag.deleteMany({ where: { clinicId: current.id, key } });
            else
              await tx.featureFlag.upsert({
                where: { clinicId_key: { clinicId: current.id, key } },
                create: { clinicId: current.id, key, enabled, updatedById: actor.id, updatedByName: actor.name },
                update: { enabled, updatedById: actor.id, updatedByName: actor.name },
              });
          }
          changed.push("featureOverrides");
          continue;
        }
        if (k === "planId" && v !== current.planId && !can(role, "billing:write")) {
          throw forbidden("Changing a clinic plan requires billing write permission.");
        }
        if (k === "slug" && v !== current.slug && (await slugTaken(tx, v as string, current.id))) {
          throw conflict("That booking slug is already taken.");
        }
        beforeSnap[k] = (current as unknown as Record<string, unknown>)[k];
        afterSnap[k] = v;
        if (k === "currency") data.currency = String(v).toUpperCase();
        else if (k === "rwg" || k === "pms")
          data[k] = json(Object.fromEntries(Object.entries({ ...(current[k] as object), ...(v as object) }).filter(([, x]) => x !== null)));
        else if (k === "trialEndsAt") data.trialEndsAt = v ? new Date(v as string) : null;
        else data[k] = v;
        changed.push(k);
      }

      if (changed.length) {
        const updated = await tx.clinic.update({ where: { id: current.id }, data, include });
        const action =
          body.status === "suspended" && current.status !== "suspended"
            ? "Suspended clinic"
            : body.status === "active" && current.status !== "active"
              ? "Reactivated clinic"
              : body.planId && body.planId !== current.planId
                ? "Changed clinic plan"
                : `Edited clinic (${changed.join(", ")})`;
        await audit(tx, actor, {
          action,
          category: "clinic",
          target: updated.name,
          clinicId: updated.id,
          before: beforeSnap,
          after: afterSnap,
        });
        return toClinic(updated);
      }
      return toClinic(current);
    }),
);

export const POST = handler(
  {
    summary: "Manage clinic owner invite (send, resend, or revoke)",
    access: { kind: "platform", permission: "clinics:write" },
    params,
    body: z.discriminatedUnion("action", [
      z.object({ action: z.literal("send"), ownerName: z.string().trim().min(1).max(120), ownerEmail: z.string().trim().toLowerCase().email() }),
      z.object({ action: z.literal("resend"), inviteId: zId }),
      z.object({ action: z.literal("revoke"), inviteId: zId }),
    ]),
  },
  async ({ params, body, actor }) => {
    let emailLogId: string | null = null;
    await withPlatform(async (tx) => {
      const clinic = await tx.clinic.findUnique({ where: { id: params.id } });
      if (!clinic) throw notFound("Clinic");
      if (body.action === "send") {
        const res = await createClinicOwnerInvite(tx, actor, {
          clinicId: clinic.id,
          clinicName: clinic.name,
          email: body.ownerEmail,
          name: body.ownerName,
        });
        emailLogId = res.emailLogId;
      } else if (body.action === "resend") {
        const res = await resendInviteById(tx, actor, body.inviteId);
        emailLogId = res.emailLogId;
      } else {
        await revokeInviteById(tx, actor, body.inviteId);
      }
    });
    if (emailLogId) await dispatchEmailJobs([emailLogId]);
    return { ok: true };
  },
);
