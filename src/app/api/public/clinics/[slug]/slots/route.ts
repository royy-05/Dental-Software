import { z } from "zod";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { slotsForDay } from "@/server/services/booking";
import { resolveClinicSlug } from "@/server/services/public";
import { zDay, zId, zSessionId } from "@/lib/schemas";
import { fromDayKey } from "@/lib/time";
import { slugParams } from "@/server/public-params";

const query = z.object({
  reasonId: zId,
  locationId: zId.optional(),
  date: zDay,
  providerId: z.string().max(64).optional(),
  sessionId: zSessionId.optional(),
});

export const GET = handler(
  { summary: "Bookable slots for one day (supports 'any' provider)", access: { kind: "public", rateLimit: "publicReadPerIp" }, params: slugParams, query },
  async ({ params, query }) => {
    const clinicId = await resolveClinicSlug(params.slug);
    const providerId = query.providerId && query.providerId !== "any" ? query.providerId : undefined;
    return withTenant(clinicId, (tx) =>
      slotsForDay(tx, clinicId, query.reasonId, fromDayKey(query.date), {
        locationId: query.locationId,
        providerId,
        sessionId: query.sessionId,
      }),
    );
  },
);
