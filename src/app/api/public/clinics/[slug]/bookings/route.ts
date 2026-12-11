import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { badRequest } from "@/server/errors";
import { patientActor } from "@/server/audit";
import { enforce } from "@/server/rate-limit";
import { userAgent } from "@/server/request";
import { createBooking } from "@/server/services/booking";
import { resolveClinicSlug } from "@/server/services/public";
import { enqueueMessages } from "@/server/jobs/queue";
import { zBookingBody } from "@/lib/schemas";
import { slugParams } from "@/server/public-params";

export const POST = handler(
  {
    summary: "Book an appointment online (rate limited per IP and clinic, verified email, idempotent, advisory locked)",
    access: { kind: "public", rateLimit: "publicBookingPerIp" },
    params: slugParams,
    body: zBookingBody,
  },
  async ({ params, body, ip, req }) => {
    if (body.website) throw badRequest("Could not complete the booking.");
    const clinicId = await resolveClinicSlug(params.slug);
    await enforce(`publicBookingPerClinic:${clinicId}`, 120, 3600);

    const { website: _hp, ...rest } = body;
    const result = await withTenant(clinicId, (tx) =>
      createBooking(
        tx,
        clinicId,
        {
          ...rest,
          source: body.source ?? "booking_page",
          bookedBy: "patient",
          consent: { ip, userAgent: userAgent(req.headers) },
        },
        patientActor(ip),
      ),
    );
    await enqueueMessages(result.jobs);

    const a = result.appointment;
    const summary = await withTenant(clinicId, async (tx) => {
      const [clinic, loc, prov, reason] = await Promise.all([
        tx.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { timeZone: true } }),
        a.locationId ? tx.location.findUnique({ where: { id: a.locationId }, select: { name: true, address: true, city: true } }) : Promise.resolve(null),
        tx.provider.findUnique({ where: { id: a.providerId }, select: { displayName: true } }),
        tx.reason.findUnique({ where: { id: a.reasonId }, select: { name: true, duration: true } }),
      ]);
      return {
        id: a.id,
        status: a.status,
        start: a.start,
        end: a.end,
        timeZone: clinic.timeZone,
        locationName: loc ? [loc.name, loc.address, loc.city].filter(Boolean).join(", ") : "",
        providerName: prov?.displayName ?? "",
        reasonName: reason?.name ?? "",
        duration: reason?.duration ?? 30,
        idempotencyReused: !!result.idempotencyReused,
      };
    });

    return summary;
  },
);
