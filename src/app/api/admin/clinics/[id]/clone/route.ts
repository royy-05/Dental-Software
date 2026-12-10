import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { cloneClinicSettings } from "@/server/services/admin";
import { zId } from "@/lib/schemas";

export const POST = handler(
  {
    summary: "Clone branding, hours, settings and published booking flow from another clinic",
    access: { kind: "platform", permission: "clinics:write" },
    params: z.object({ id: zId }),
    body: z.object({ sourceClinicId: zId }),
  },
  async ({ params, body, actor }) => {
    await withPlatform((tx) => cloneClinicSettings(tx, body.sourceClinicId, params.id, actor));
    return { ok: true };
  },
);
