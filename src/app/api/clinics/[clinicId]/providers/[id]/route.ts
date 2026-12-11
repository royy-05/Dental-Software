import { handler, idParams } from "@/server/http";
import { withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { conflict, notFound } from "@/server/errors";
import { updateProvider } from "@/server/services/config";
import { zProviderBody } from "@/lib/schemas";

const params = idParams("id");

export const PATCH = handler(
  {
    summary: "Edit a provider (profile, locations, reasons, bio, languages, active)",
    access: { kind: "clinic", permission: "providers:manage" },
    params,
    body: zProviderBody.partial(),
  },
  async ({ clinicId, params, body, actor }) =>
    withTenant(clinicId, async (tx) => {
      const p = await updateProvider(tx, clinicId, params.id, body);
      await audit(tx, actor, {
        action: `Edited provider ${p.displayName}`,
        category: "settings",
        target: p.displayName,
        clinicId,
        after: { displayName: p.displayName, active: p.active, locationIds: p.locationIds, reasonIds: p.reasonIds },
      });
      return p;
    }),
);

export const DELETE = handler(
  { summary: "Delete a provider (blocked while upcoming appointments exist)", access: { kind: "clinic", permission: "providers:manage" }, params },
  async ({ clinicId, params, actor }) =>
    withTenant(clinicId, async (tx) => {
      const p = await tx.provider.findUnique({ where: { id: params.id } });
      if (!p) throw notFound("Provider");
      const future = await tx.appointment.count({
        where: { providerId: params.id, status: { in: ["pending", "unconfirmed", "confirmed"] }, start: { gte: new Date() } },
      });
      if (future > 0) throw conflict(`${p.displayName} has upcoming appointments. Deactivate instead.`);
      await tx.provider.delete({ where: { id: p.id } });
      await audit(tx, actor, { action: `Deleted provider ${p.displayName}`, category: "settings", target: p.displayName, clinicId, before: p });
      return { ok: true };
    }),
);
