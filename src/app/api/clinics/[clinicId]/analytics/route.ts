import { NextResponse } from "next/server";
import { z } from "zod";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { toCsv } from "@/lib/csv";
import { dbToWall } from "@/server/mappers";

const querySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  days: z.coerce.number().int().min(7).max(365).optional().default(30),
  format: z.enum(["json", "csv"]).optional().default("json"),
});

export const GET = handler(
  { summary: "Clinic analytics: bookings over time, by status, by source, no-show rate, top reasons and providers", access: { kind: "clinic", permission: "reports:view" }, query: querySchema },
  async ({ clinicId, query, actor }) =>
    withTenant(clinicId, async (tx) => {
      const end = query.to ? new Date(`${query.to}T23:59:59.999Z`) : new Date();
      const start = query.from
        ? new Date(`${query.from}T00:00:00.000Z`)
        : new Date(end.getTime() - (query.days - 1) * 86_400_000);
      const fromKey = start.toISOString().slice(0, 10);
      const toKey = end.toISOString().slice(0, 10);

      const [appts, providers, reasons] = await Promise.all([
        tx.appointment.findMany({
          where: {
            start: { gte: new Date(`${fromKey}T00:00:00.000Z`), lte: new Date(`${toKey}T23:59:59.999Z`) },
          },
          select: { id: true, start: true, status: true, source: true, reasonId: true, providerId: true, patientType: true },
          orderBy: { start: "asc" },
        }),
        tx.provider.findMany({ select: { id: true, displayName: true } }),
        tx.reason.findMany({ select: { id: true, name: true } }),
      ]);

      const normStatus = (s: string) => (s === "unconfirmed" ? "pending" : s === "complete" ? "completed" : s);
      const normSource = (s: string) =>
        s === "staff" || s === "manual" ? "manual" : s === "widget" || s === "website" ? "widget" : "booking_page";

      const byStatusMap = new Map<string, number>();
      const bySourceMap = new Map<string, number>();
      const byReasonMap = new Map<string, number>();
      const byProviderMap = new Map<string, number>();
      const byDayMap = new Map<string, { day: string; total: number; confirmed: number; completed: number; cancelled: number; noShow: number }>();

      let newPatients = 0;
      let returningPatients = 0;

      for (const a of appts) {
        const st = normStatus(a.status);
        const src = normSource(a.source);
        const day = dbToWall(a.start).slice(0, 10);

        byStatusMap.set(st, (byStatusMap.get(st) ?? 0) + 1);
        bySourceMap.set(src, (bySourceMap.get(src) ?? 0) + 1);
        if (st !== "cancelled" && st !== "declined") {
          byReasonMap.set(a.reasonId, (byReasonMap.get(a.reasonId) ?? 0) + 1);
          byProviderMap.set(a.providerId, (byProviderMap.get(a.providerId) ?? 0) + 1);
        }
        if (a.patientType === "new") newPatients++;
        else returningPatients++;

        const cur = byDayMap.get(day) ?? { day, total: 0, confirmed: 0, completed: 0, cancelled: 0, noShow: 0 };
        cur.total++;
        if (st === "confirmed") cur.confirmed++;
        if (st === "completed") cur.completed++;
        if (st === "cancelled") cur.cancelled++;
        if (st === "no_show") cur.noShow++;
        byDayMap.set(day, cur);
      }

      const completed = byStatusMap.get("completed") ?? 0;
      const noShows = byStatusMap.get("no_show") ?? 0;
      const noShowRate = completed + noShows > 0 ? Math.round((noShows / (completed + noShows)) * 100) : 0;

      const overTime = [...byDayMap.values()].sort((a, b) => a.day.localeCompare(b.day));
      const topReasons = [...byReasonMap.entries()]
        .map(([id, count]) => ({ id, name: reasons.find((r) => r.id === id)?.name ?? "Visit reason", count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8);
      const topProviders = [...byProviderMap.entries()]
        .map(([id, count]) => ({ id, name: providers.find((p) => p.id === id)?.displayName ?? "Provider", count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8);

      if (query.format === "csv") {
        await audit(tx, actor, { action: "Exported clinic analytics CSV", category: "export", target: `${fromKey} to ${toKey}`, clinicId });
        const csv = toCsv(
          ["Date", "Total Bookings", "Confirmed", "Completed", "Cancelled", "No-shows"],
          overTime.map((r) => [r.day, r.total, r.confirmed, r.completed, r.cancelled, r.noShow]),
        );
        return new NextResponse(csv, {
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": `attachment; filename="clinic-analytics-${fromKey}-${toKey}.csv"`,
          },
        });
      }

      return {
        from: fromKey,
        to: toKey,
        summary: {
          totalBookings: appts.length,
          completed,
          cancelled: byStatusMap.get("cancelled") ?? 0,
          pending: byStatusMap.get("pending") ?? 0,
          confirmed: byStatusMap.get("confirmed") ?? 0,
          noShows,
          noShowRate,
          newPatients,
          returningPatients,
        },
        overTime,
        byStatus: [...byStatusMap.entries()].map(([status, count]) => ({ status, count })),
        bySource: [...bySourceMap.entries()].map(([source, count]) => ({ source, count })),
        topReasons,
        topProviders,
      };
    }),
);
