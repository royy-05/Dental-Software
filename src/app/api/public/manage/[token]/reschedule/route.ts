import { z } from "zod";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { patientActor } from "@/server/audit";
import { conflict } from "@/server/errors";
import { isSlotAvailable } from "@/lib/slots";
import { fromWall } from "@/lib/time";
import { loadSlotContext, rescheduleBooking } from "@/server/services/booking";
import { enqueueMessages } from "@/server/jobs/queue";
import { zWall } from "@/lib/schemas";
import { assertInsideWindow, resolveManageToken, tokenParams } from "@/server/public-params";

export const POST = handler(
  {
    summary: "Patient reschedules from manage link (reissues token, emails patient and clinic)",
    access: { kind: "public", rateLimit: "manageLinkPerIp" },
    params: tokenParams,
    body: z.object({ start: zWall, providerId: z.string().min(1).max(64) }),
  },
  async ({ params, body, ip }) => {
    const { appointmentId, clinicId, cutoffHours } = await resolveManageToken(params.token);
    await assertInsideWindow(clinicId, appointmentId, cutoffHours);

    const result = await withTenant(clinicId, async (tx) => {
      let chosenProviderId = body.providerId;
      if (chosenProviderId === "any") {
        const appt = await tx.appointment.findUniqueOrThrow({ where: { id: appointmentId }, select: { reasonId: true, locationId: true } });
        const start = fromWall(body.start);
        const loaded = await loadSlotContext(tx, clinicId, appt.reasonId, {
          from: start,
          to: start,
          locationId: appt.locationId ?? undefined,
          ignoreAppointmentId: appointmentId,
        });
        const match = loaded
          ? loaded.providers.find(
              (p) =>
                p.active &&
                p.showOnline &&
                loaded.reason.providerIds.includes(p.id) &&
                isSlotAvailable({ start, providerId: p.id }, loaded.ctx),
            )
          : null;
        if (!match) throw conflict("That time is no longer available. Please pick another time.", "slot_taken");
        chosenProviderId = match.id;
      }
      return rescheduleBooking(
        tx,
        clinicId,
        appointmentId,
        { start: body.start, providerId: chosenProviderId, by: "patient" },
        patientActor(ip, "Patient (reschedule link)"),
      );
    });

    await enqueueMessages(result.jobs);
    return {
      ok: true,
      start: result.appointment.start,
      end: result.appointment.end,
      providerId: result.appointment.providerId,
      status: result.appointment.status,
    };
  },
);
