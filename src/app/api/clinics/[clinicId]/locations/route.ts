import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { createLocation, listLocations } from "@/server/services/config";
import { zLocationBody } from "@/lib/schemas";

export const GET = handler(
  { summary: "List clinic locations", access: { kind: "clinic", permission: "appointments:view" } },
  async ({ clinicId }) => withTenant(clinicId, listLocations),
);

export const POST = handler(
  { summary: "Create a clinic location", access: { kind: "clinic", permission: "locations:manage" }, body: zLocationBody },
  async ({ clinicId, body, actor }) =>
    withTenant(clinicId, async (tx) => {
      const loc = await createLocation(tx, clinicId, body);
      await audit(tx, actor, {
        action: `Added location ${loc.name}`,
        category: "settings",
        target: loc.name,
        clinicId,
        after: loc,
      });
      return loc;
    }),
);
