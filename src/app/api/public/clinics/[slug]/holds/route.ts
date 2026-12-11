import { z } from "zod";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { createHold, releaseHold } from "@/server/services/booking";
import { resolveClinicSlug } from "@/server/services/public";
import { zId, zSessionId, zWall } from "@/lib/schemas";
import { slugParams } from "@/server/public-params";

export const POST = handler(
  {
    summary: "Hold a slot for 5 minutes (supports concrete providerId or 'any')",
    access: { kind: "public", rateLimit: "publicHoldPerIp" },
    params: slugParams,
    body: z.object({
      reasonId: zId,
      locationId: zId.optional(),
      start: zWall,
      providerId: z.string().min(1).max(64),
      sessionId: zSessionId,
    }),
  },
  async ({ params, body }) => {
    const clinicId = await resolveClinicSlug(params.slug);
    return withTenant(clinicId, (tx) => createHold(tx, clinicId, body));
  },
);

export const DELETE = handler(
  {
    summary: "Release a 5-minute slot hold",
    access: { kind: "public", rateLimit: "publicHoldPerIp" },
    params: slugParams,
    body: z.object({ holdId: zId, sessionId: zSessionId }),
  },
  async ({ params, body }) => {
    const clinicId = await resolveClinicSlug(params.slug);
    await withTenant(clinicId, (tx) => releaseHold(tx, body.holdId, body.sessionId));
    return { ok: true };
  },
);
