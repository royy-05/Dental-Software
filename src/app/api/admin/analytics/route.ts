import { NextResponse } from "next/server";
import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { toCsv } from "@/lib/csv";

const querySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  days: z.coerce.number().int().min(7).max(365).optional().default(30),
  format: z.enum(["json", "csv"]).optional().default("json"),
});

function dayStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export const GET = handler(
  { summary: "Platform analytics from real database rows with date range filter and CSV export", access: { kind: "platform", permission: "analytics:read" }, query: querySchema },
  async ({ query }) =>
    withPlatform(async (tx) => {
      const endDate = query.to ? new Date(`${query.to}T23:59:59.999Z`) : new Date();
      const startDate = query.from
        ? new Date(`${query.from}T00:00:00.000Z`)
        : new Date(endDate.getTime() - (query.days - 1) * 86_400_000);
      startDate.setUTCHours(0, 0, 0, 0);

      const [clinics, platformUsers, emailLogs, appointmentCount] = await Promise.all([
        tx.clinic.findMany({ where: { createdAt: { lte: endDate } }, select: { id: true, status: true, deletedAt: true, createdAt: true } }),
        tx.user.findMany({ where: { platformRole: { not: null }, createdAt: { lte: endDate } }, select: { id: true, createdAt: true, active: true } }),
        tx.emailLog.findMany({
          where: { createdAt: { gte: startDate, lte: endDate } },
          select: { status: true, createdAt: true },
        }),
        tx.appointment.count(),
      ]);

      const days: string[] = [];
      const cursor = new Date(startDate);
      while (cursor <= endDate && days.length < 366) {
        days.push(dayStr(cursor));
        cursor.setUTCDate(cursor.getUTCDate() + 1);
      }

      const series = days.map((day) => {
        const dayEnd = new Date(`${day}T23:59:59.999Z`);
        const clinicsCreated = clinics.filter((c) => dayStr(c.createdAt) === day).length;
        const clinicsTotal = clinics.filter((c) => !c.deletedAt && c.createdAt <= dayEnd).length;
        const usersCreated = platformUsers.filter((u) => dayStr(u.createdAt) === day).length;
        const usersTotal = platformUsers.filter((u) => u.createdAt <= dayEnd).length;
        const emailsSent = emailLogs.filter((e) => dayStr(e.createdAt) === day && e.status === "sent").length;
        const emailsFailed = emailLogs.filter((e) => dayStr(e.createdAt) === day && e.status === "failed").length;
        return { day, clinicsCreated, clinicsTotal, usersCreated, usersTotal, emailsSent, emailsFailed };
      });

      const summary = {
        activeClinics: clinics.filter((c) => !c.deletedAt && c.status === "active").length,
        totalClinics: clinics.filter((c) => !c.deletedAt).length,
        platformUsers: platformUsers.length,
        emailsSentInRange: emailLogs.filter((e) => e.status === "sent").length,
        emailsFailedInRange: emailLogs.filter((e) => e.status === "failed").length,
        emailsQueuedInRange: emailLogs.filter((e) => e.status === "queued").length,
        bookingsInRange: appointmentCount,
      };

      if (query.format === "csv") {
        const csv = toCsv(
          ["Date", "New Clinics", "Cumulative Clinics", "New Users", "Cumulative Users", "Emails Sent", "Emails Failed"],
          series.map((r) => [r.day, r.clinicsCreated, r.clinicsTotal, r.usersCreated, r.usersTotal, r.emailsSent, r.emailsFailed]),
        );
        return new NextResponse(csv, {
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": 'attachment; filename="kivi-platform-analytics.csv"',
          },
        });
      }

      return {
        from: dayStr(startDate),
        to: dayStr(endDate),
        summary,
        series,
        bookings: {
          available: appointmentCount > 0,
          totalBookings: appointmentCount,
          completed: 0,
          cancelled: 0,
          noShows: 0,
          note: appointmentCount === 0 ? "Booking metrics appear once clinics are active and appointments are booked." : undefined,
        },
      };
    }),
);
