import { z } from "zod";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { slotsForDay } from "@/server/services/booking";
import { zDay } from "@/lib/schemas";
import { fromDayKey } from "@/lib/time";
import { resolveManageToken, tokenParams } from "@/server/public-params";

export const GET = handler(
  {
    summary: "Slots for patient reschedule (respects original location and excludes current booking)",
    access: { kind: "public", rateLimit: "manageLinkPerIp" },
    params: tokenParams,
    query: z.object({ date: zDay, providerId: z.string().max(64).optional() }),
  },
  async ({ params, query }) => {
    const { appointmentId, clinicId } = await resolveManageToken(params.token);
    const providerId = query.providerId && query.providerId !== "any" ? query.providerId : undefined;
    return withTenant(clinicId, async (tx) => {
      const a = await tx.appointment.findUniqueOrThrow({ where: { id: appointmentId }, select: { reasonId: true, locationId: true } });
      return slotsForDay(tx, clinicId, a.reasonId, fromDayKey(query.date), {
        locationId: a.locationId ?? undefined,
        providerId,
        ignoreAppointmentId: appointmentId,
      });
    });
  },
);
