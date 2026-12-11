import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { toBlockout, toHoliday, toLocation, toProvider, toReason, toScheduleOverride, providerInclude, reasonInclude } from "@/server/mappers";
import { publishedFlow } from "@/server/services/booking";

export const GET = handler(
  {
    summary: "Clinic schedule bundle: hours, multi-range provider hours, breaks, time off, overrides, holidays, blockouts and slot rules",
    access: { kind: "clinic", permission: "schedule:manage" },
  },
  async ({ clinicId }) =>
    withTenant(clinicId, async (tx) => {
      const [clinic, locations, providers, reasons, multiHours, overrides, holidays, blockouts, flow] = await Promise.all([
        tx.clinic.findUniqueOrThrow({ where: { id: clinicId } }),
        tx.location.findMany({ orderBy: [{ order: "asc" }, { createdAt: "asc" }] }),
        tx.provider.findMany({ include: providerInclude, orderBy: { order: "asc" } }),
        tx.reason.findMany({ include: reasonInclude, orderBy: { order: "asc" } }),
        tx.providerHours.findMany({ where: { enabled: true }, orderBy: [{ weekday: "asc" }, { start: "asc" }] }),
        tx.scheduleOverride.findMany({ orderBy: { date: "asc" } }),
        tx.holiday.findMany({ orderBy: { date: "asc" } }),
        tx.blockout.findMany({ orderBy: { start: "asc" } }),
        publishedFlow(tx, clinicId),
      ]);

      const rules = flow?.rules ?? { slotInterval: 15, bufferMinutes: 0, minNoticeHours: 2, bookingWindowDays: 60, dailyCap: 0, cancellationWindowHours: 24, acceptingPatients: true, pausedMessage: "" };

      return {
        timeZone: clinic.timeZone,
        clinicHours: clinic.hours,
        settings: { slotInterval: rules.slotInterval ?? 15, bufferMinutes: rules.bufferMinutes ?? 0 },
        rules,
        locations: locations.map(toLocation),
        providers: providers.map(toProvider),
        reasons: reasons.map(toReason),
        multiHours: multiHours.map((h) => ({
          id: h.id,
          providerId: h.providerId,
          locationId: h.locationId,
          weekday: h.weekday,
          start: h.start,
          end: h.end,
        })),
        overrides: overrides.map(toScheduleOverride),
        holidays: holidays.map(toHoliday),
        blockouts: blockouts.map(toBlockout),
      };
    }),
);
