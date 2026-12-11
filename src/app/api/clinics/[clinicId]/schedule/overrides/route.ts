import { z } from "zod";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { badRequest, notFound } from "@/server/errors";
import { dayToDb, json, toScheduleOverride } from "@/server/mappers";
import { zDay, zHm, zId, zText } from "@/lib/schemas";

const createSchema = z.object({
  date: zDay,
  providerId: zId.nullable().optional(),
  locationId: zId.nullable().optional(),
  closed: z.boolean().default(false),
  ranges: z.array(z.object({ start: zHm, end: zHm })).max(10).default([]),
  note: zText(200).default(""),
});

export const POST = handler(
  { summary: "Add a date-specific schedule override (clinic, location or provider)", access: { kind: "clinic", permission: "schedule:manage" }, body: createSchema },
  async ({ clinicId, body, actor }) =>
    withTenant(clinicId, async (tx) => {
      if (!body.closed) {
        for (const r of body.ranges) if (r.start >= r.end) throw badRequest("Override end time must be after start time.");
      }
      const row = await tx.scheduleOverride.create({
        data: {
          clinicId,
          providerId: body.providerId ?? null,
          locationId: body.locationId ?? null,
          date: dayToDb(body.date),
          closed: body.closed,
          ranges: json(body.closed ? [] : body.ranges),
          note: body.note,
        },
      });
      await audit(tx, actor, {
        action: `Added schedule override for ${body.date}`,
        category: "settings",
        target: body.date,
        clinicId,
        after: { date: body.date, closed: body.closed, ranges: body.ranges },
      });
      return toScheduleOverride(row);
    }),
);

export const DELETE = handler(
  { summary: "Delete a date-specific schedule override", access: { kind: "clinic", permission: "schedule:manage" }, query: z.object({ id: zId }) },
  async ({ clinicId, query, actor }) =>
    withTenant(clinicId, async (tx) => {
      const cur = await tx.scheduleOverride.findUnique({ where: { id: query.id } });
      if (!cur) throw notFound("Schedule override");
      await tx.scheduleOverride.delete({ where: { id: cur.id } });
      await audit(tx, actor, { action: "Deleted schedule override", category: "settings", target: cur.date.toISOString().slice(0, 10), clinicId });
      return { ok: true };
    }),
);
