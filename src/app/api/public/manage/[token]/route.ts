import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { resolveManageToken, tokenParams } from "@/server/public-params";
import { dbToWall } from "@/server/mappers";
import { publicBundle } from "@/server/services/public";
import { fromWall, nowInZone } from "@/lib/time";

export const GET = handler(
  { summary: "Patient manage-booking view from signed single-active token", access: { kind: "public", rateLimit: "manageLinkPerIp" }, params: tokenParams },
  async ({ params }) => {
    const resolved = await resolveManageToken(params.token);
    return withTenant(resolved.clinicId, async (tx) => {
      const [row, bundle] = await Promise.all([
        tx.appointment.findUniqueOrThrow({
          where: { id: resolved.appointmentId },
          include: {
            patient: { select: { firstName: true, lastName: true } },
            location: { select: { id: true, name: true, address: true, city: true, mapLink: true } },
          },
        }),
        publicBundle(tx, resolved.clinicId, "booking_page"),
      ]);

      const startWall = dbToWall(row.start);
      const endWall = dbToWall(row.end);
      const reason = bundle.reasons.find((r) => r.id === row.reasonId) ?? null;
      const provider = bundle.providers.find((p) => p.id === row.providerId) ?? null;
      const eligibleProviders = bundle.providers.filter(
        (p) =>
          (!reason || reason.providerIds.includes(p.id)) &&
          (!row.locationId || !p.locationIds?.length || p.locationIds.includes(row.locationId)),
      );

      const hoursUntilStart = (fromWall(startWall).getTime() - nowInZone(bundle.clinic.timeZone).getTime()) / 3600000;
      const activeStatus = ["pending", "unconfirmed", "confirmed"].includes(row.status);
      const canModify = activeStatus && hoursUntilStart >= resolved.cutoffHours;
      const cutoffMessage = !activeStatus
        ? "This appointment is no longer active."
        : hoursUntilStart < resolved.cutoffHours
          ? `Online changes close ${resolved.cutoffHours} hours before your visit. Please call ${bundle.clinic.phone || bundle.clinic.name}.`
          : null;

      return {
        clinic: {
          name: bundle.clinic.name,
          slug: bundle.clinic.slug,
          phone: bundle.clinic.phone,
          email: bundle.clinic.email,
          address: bundle.clinic.address,
          timeZone: bundle.clinic.timeZone,
          primaryColor: bundle.clinic.primaryColor,
          logoUrl: bundle.clinic.logoUrl,
        },
        appointment: {
          id: row.id,
          start: startWall,
          end: endWall,
          status: row.status,
          reasonId: row.reasonId,
          providerId: row.providerId,
          locationId: row.locationId,
          patientName: `${row.patient.firstName} ${row.patient.lastName}`.trim(),
        },
        reason: reason ? { id: reason.id, name: reason.name, duration: reason.duration } : null,
        provider: provider ? { id: provider.id, displayName: provider.displayName, specialty: provider.specialty } : null,
        location: row.location ?? null,
        providers: eligibleProviders.map((p) => ({ id: p.id, displayName: p.displayName, specialty: p.specialty })),
        cutoffHours: resolved.cutoffHours,
        canModify,
        cutoffMessage,
      };
    });
  },
);
