import { z } from "zod";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { badRequest, notFound } from "@/server/errors";
import { dayToDb } from "@/server/mappers";
import { zBreak, zHm, zId, zTimeOff } from "@/lib/schemas";

const bodySchema = z.object({
  providerId: zId,
  locationId: zId.nullable().optional(),
  ranges: z.array(
    z.object({
      weekday: z.number().int().min(0).max(6),
      start: zHm,
      end: zHm,
    }),
  ).max(50),
  breaks: z.array(zBreak).max(30).optional(),
  timeOff: z.array(zTimeOff).max(100).optional(),
});

export const PUT = handler(
  {
    summary: "Save weekly working hour ranges (multiple ranges supported) per provider and location",
    access: { kind: "clinic", permission: "schedule:manage" },
    body: bodySchema,
  },
  async ({ clinicId, body, actor }) =>
    withTenant(clinicId, async (tx) => {
      const provider = await tx.provider.findUnique({ where: { id: body.providerId } });
      if (!provider) throw notFound("Provider");

      for (const r of body.ranges) {
        if (r.start >= r.end) throw badRequest(`End time must be after start time (${r.start} - ${r.end}).`);
      }

      const locId = body.locationId ?? null;
      await tx.providerHours.deleteMany({ where: { providerId: provider.id, locationId: locId } });
      if (body.ranges.length > 0) {
        await tx.providerHours.createMany({
          data: body.ranges.map((r) => ({
            clinicId,
            providerId: provider.id,
            locationId: locId,
            weekday: r.weekday,
            enabled: true,
            start: r.start,
            end: r.end,
          })),
        });
      }

      if (body.breaks) {
        for (const x of body.breaks) if (x.start >= x.end) throw badRequest("Breaks must end after they start.");
        await tx.providerBreak.deleteMany({ where: { providerId: provider.id } });
        await tx.providerBreak.createMany({
          data: body.breaks.map((x) => ({ clinicId, providerId: provider.id, weekday: x.weekday === "all" ? null : x.weekday, start: x.start, end: x.end, label: x.label })),
        });
      }

      if (body.timeOff) {
        for (const t of body.timeOff) if (t.start > t.end) throw badRequest("Time off end date must be on or after start date.");
        await tx.providerTimeOff.deleteMany({ where: { providerId: provider.id } });
        await tx.providerTimeOff.createMany({
          data: body.timeOff.map((t) => ({ clinicId, providerId: provider.id, start: dayToDb(t.start), end: dayToDb(t.end), reason: t.reason })),
        });
      }

      await audit(tx, actor, {
        action: `Updated working schedule for ${provider.displayName}`,
        category: "settings",
        target: provider.displayName,
        clinicId,
        after: { locationId: locId, rangeCount: body.ranges.length },
      });

      return { ok: true };
    }),
);
