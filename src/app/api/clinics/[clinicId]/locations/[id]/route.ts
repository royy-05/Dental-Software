import { handler, idParams } from "@/server/http";
import { withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { deleteLocation, updateLocation } from "@/server/services/config";
import { zLocationBody } from "@/lib/schemas";

const params = idParams("id");

export const PATCH = handler(
  { summary: "Edit a clinic location", access: { kind: "clinic", permission: "locations:manage" }, params, body: zLocationBody.partial() },
  async ({ clinicId, params, body, actor }) =>
    withTenant(clinicId, async (tx) => {
      const before = await tx.location.findUnique({ where: { id: params.id } });
      const loc = await updateLocation(tx, clinicId, params.id, body);
      await audit(tx, actor, {
        action: `Updated location ${loc.name}`,
        category: "settings",
        target: loc.name,
        clinicId,
        before,
        after: loc,
      });
      return loc;
    }),
);

export const DELETE = handler(
  { summary: "Delete a clinic location", access: { kind: "clinic", permission: "locations:manage" }, params },
  async ({ clinicId, params, actor }) =>
    withTenant(clinicId, async (tx) => {
      const removed = await deleteLocation(tx, params.id);
      await audit(tx, actor, {
        action: `Deleted location ${removed.name}`,
        category: "settings",
        target: removed.name,
        clinicId,
        before: removed,
      });
      return { ok: true };
    }),
);
