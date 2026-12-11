import { z } from "zod";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { availabilityMap } from "@/server/services/booking";
import { zDay } from "@/lib/schemas";
import { fromDayKey } from "@/lib/time";
import { resolveManageToken, tokenParams } from "@/server/public-params";

export const GET = handler(
  {
    summary: "Day availability for patient reschedule via manage link",
    access: { kind: "public", rateLimit: "manageLinkPerIp" },
    params: tokenParams,
    query: z.object({ from: zDay, days: z.coerce.number().int().min(1).max(62).default(42), providerId: z.string().max(64).optional() }),
  },
  async ({ params, query }) => {
    const { appointmentId, clinicId } = await resolveManageToken(params.token);
    const providerId = query.providerId && query.providerId !== "any" ? query.providerId : undefined;
    return withTenant(clinicId, async (tx) => {
      const a = await tx.appointment.findUniqueOrThrow({ where: { id: appointmentId }, select: { reasonId: true, locationId: true } });
      return availabilityMap(tx, clinicId, a.reasonId, fromDayKey(query.from), query.days, {
        locationId: a.locationId ?? undefined,
        providerId,
        ignoreAppointmentId: appointmentId,
      });
    });
  },
);
