import { z } from "zod";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { availabilityMap } from "@/server/services/booking";
import { resolveClinicSlug } from "@/server/services/public";
import { zDay, zId, zSessionId } from "@/lib/schemas";
import { fromDayKey } from "@/lib/time";
import { slugParams } from "@/server/public-params";

const query = z.object({
  reasonId: zId,
  locationId: zId.optional(),
  from: zDay,
  days: z.coerce.number().int().min(1).max(62).default(42),
  providerId: z.string().max(64).optional(),
  sessionId: zSessionId.optional(),
});

export const GET = handler(
  { summary: "Bookable slot counts per day for a clinic", access: { kind: "public", rateLimit: "publicReadPerIp" }, params: slugParams, query },
  async ({ params, query }) => {
    const clinicId = await resolveClinicSlug(params.slug);
    const providerId = query.providerId && query.providerId !== "any" ? query.providerId : undefined;
    return withTenant(clinicId, (tx) =>
      availabilityMap(tx, clinicId, query.reasonId, fromDayKey(query.from), query.days, {
        locationId: query.locationId,
        providerId,
        sessionId: query.sessionId,
      }),
    );
  },
);
