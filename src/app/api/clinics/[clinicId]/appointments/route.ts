import { z } from "zod";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { appointmentListInclude, toAppointment } from "@/server/mappers";
import { listQuery, windowFor } from "@/server/services/appointments";
import { createBooking } from "@/server/services/booking";
import { enqueueMessages } from "@/server/jobs/queue";
import { zBookingBody, zId } from "@/lib/schemas";

const querySchema = listQuery.extend({
  locationId: zId.optional(),
  reasonId: zId.optional(),
  q: z.string().trim().max(100).optional(),
});

export const GET = handler(
  { summary: "Appointments filtered by date range, status, provider, location, reason or patient search", access: { kind: "clinic", permission: "appointments:view" }, query: querySchema },
  async ({ clinicId, query }) =>
    withTenant(clinicId, async (tx) => {
      const where: Record<string, unknown> = {
        start: windowFor(query),
        ...(query.status ? { status: query.status } : {}),
        ...(query.providerId ? { providerId: query.providerId } : {}),
        ...(query.locationId ? { locationId: query.locationId } : {}),
        ...(query.reasonId ? { reasonId: query.reasonId } : {}),
      };
      if (query.q) {
        where.patient = {
          OR: [
            { firstName: { contains: query.q, mode: "insensitive" } },
            { lastName: { contains: query.q, mode: "insensitive" } },
            { email: { contains: query.q, mode: "insensitive" } },
            { phone: { contains: query.q, mode: "insensitive" } },
          ],
        };
      }
      const rows = await tx.appointment.findMany({
        where,
        include: appointmentListInclude,
        orderBy: { start: "desc" },
        take: query.limit,
      });
      return rows.map((a) => toAppointment(a));
    }),
);

const staffBody = zBookingBody
  .omit({ website: true, holdId: true, sessionId: true, referrerId: true, utm: true, gclid: true, fbclid: true })
  .extend({ status: z.enum(["confirmed", "pending", "unconfirmed"]).default("confirmed") });

export const POST = handler(
  { summary: "Manual (walk-in / phone) appointment booking under clinic booking lock", access: { kind: "clinic", permission: "appointments:manage" }, body: staffBody },
  async ({ clinicId, body, actor }) => {
    const r = await withTenant(clinicId, (tx) =>
      createBooking(tx, clinicId, { ...body, source: "manual", utm: {}, bookedBy: "staff", consent: { ip: "staff-entered" } }, actor),
    );
    await enqueueMessages(r.jobs);
    return r.appointment;
  },
);
