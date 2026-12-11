import { z } from "zod";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { listProviders, reorderProviders } from "@/server/services/config";
import { zId } from "@/lib/schemas";

export const PUT = handler(
  { summary: "Save provider display order", access: { kind: "clinic", permission: "providers:manage" }, body: z.object({ ids: z.array(zId).min(1).max(200) }) },
  async ({ clinicId, body, actor }) =>
    withTenant(clinicId, async (tx) => {
      await reorderProviders(tx, body.ids);
      await audit(tx, actor, { action: "Reordered providers", category: "settings", target: "Providers", clinicId });
      return listProviders(tx);
    }),
);
