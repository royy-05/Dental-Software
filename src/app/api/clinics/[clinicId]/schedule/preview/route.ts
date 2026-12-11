import { z } from "zod";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { slotsForDay } from "@/server/services/booking";
import { fromDayKey } from "@/lib/time";
import { zDay, zId } from "@/lib/schemas";

const querySchema = z.object({
  date: zDay,
  reasonId: zId.optional(),
  providerId: zId.optional(),
  locationId: zId.optional(),
  staffOverride: z.enum(["true", "false"]).optional().default("false"),
});

export const GET = handler(
  { summary: "Live DST-safe slot preview for a chosen date, provider, location and visit reason", access: { kind: "clinic", permission: "schedule:manage" }, query: querySchema },
  async ({ clinicId, query }) =>
    withTenant(clinicId, async (tx) => {
      const clinic = await tx.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { timeZone: true } });
      let reasonId = query.reasonId;
      if (!reasonId) {
        const firstReason = await tx.reason.findFirst({ where: { active: true }, orderBy: { order: "asc" }, select: { id: true } });
        reasonId = firstReason?.id;
      }
      if (!reasonId) {
        return { timeZone: clinic.timeZone, slots: [] };
      }
      const slots = await slotsForDay(tx, clinicId, reasonId, fromDayKey(query.date), {
        providerId: query.providerId,
        locationId: query.locationId,
        staffOverride: query.staffOverride === "true",
      });
      return { timeZone: clinic.timeZone, slots };
    }),
);
