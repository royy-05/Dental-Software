import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { nowInZone, toWall } from "@/lib/time";
import { dbToWall } from "@/server/mappers";
import { addDays } from "date-fns";

export const GET = handler(
  {
    summary: "Clinic dashboard overview: today count, next 7 days, pending approvals, recent cancellations and onboarding checklist",
    access: { kind: "clinic", permission: "clinic:home" },
  },
  async ({ clinicId }) =>
    withTenant(clinicId, async (tx) => {
      const clinic = await tx.clinic.findUniqueOrThrow({ where: { id: clinicId } });
      const tzNow = nowInZone(clinic.timeZone);
      const todayKey = toWall(tzNow).slice(0, 10);
      const next7Key = toWall(addDays(tzNow, 7)).slice(0, 10);

      const todayStart = new Date(`${todayKey}T00:00:00.000Z`);
      const todayEnd = new Date(`${todayKey}T23:59:59.999Z`);
      const next7End = new Date(`${next7Key}T23:59:59.999Z`);

      const [
        todayCount,
        next7Count,
        pendingCount,
        recentCancellations,
        upcomingToday,
        locationsCount,
        providersCount,
        hoursCount,
        reasonsCount,
        membersCount,
        flow,
      ] = await Promise.all([
        tx.appointment.count({
          where: { start: { gte: todayStart, lte: todayEnd }, status: { notIn: ["cancelled", "declined"] } },
        }),
        tx.appointment.count({
          where: { start: { gte: todayStart, lte: next7End }, status: { notIn: ["cancelled", "declined"] } },
        }),
        tx.appointment.count({
          where: { status: { in: ["pending", "unconfirmed"] } },
        }),
        tx.appointment.findMany({
          where: { status: "cancelled" },
          include: { patient: { select: { firstName: true, lastName: true } } },
          orderBy: { start: "desc" },
          take: 5,
        }),
        tx.appointment.findMany({
          where: { start: { gte: todayStart, lte: todayEnd }, status: { notIn: ["cancelled", "declined"] } },
          include: { patient: { select: { firstName: true, lastName: true, phone: true } } },
          orderBy: { start: "asc" },
          take: 8,
        }),
        tx.location.count({ where: { active: true } }),
        tx.provider.count({ where: { active: true } }),
        tx.providerHours.count({ where: { enabled: true } }),
        tx.reason.count({ where: { active: true } }),
        tx.membership.count({ where: { status: "active" } }),
        tx.clinicFlow.findUnique({ where: { clinicId }, select: { draftUpdatedAt: true } }),
      ]);

      const settings = clinic.settings as { widget?: { customSlug?: string }; notifications?: { clinicAlertEmail?: string } };
      const widgetConfigured = Boolean(flow?.draftUpdatedAt || settings?.widget?.customSlug || clinic.logoUrl);

      const checklist = [
        { key: "location", label: "Add a clinic location", done: locationsCount > 0, href: "locations" },
        { key: "provider", label: "Add a doctor or clinician", done: providersCount > 0, href: "providers" },
        { key: "schedule", label: "Set working hours and slot rules", done: hoursCount > 0, href: "schedule" },
        { key: "reasons", label: "Add visit reasons", done: reasonsCount > 0, href: "reasons" },
        { key: "widget", label: "Configure booking widget settings", done: widgetConfigured, href: "widget" },
        { key: "team", label: "Invite clinic team members", done: membersCount > 1, href: "team" },
      ];

      return {
        clinic: { name: clinic.name, slug: clinic.slug, timeZone: clinic.timeZone, currency: clinic.currency },
        todayKey,
        counts: {
          today: todayCount,
          next7Days: next7Count,
          pendingApprovals: pendingCount,
          recentCancellations: recentCancellations.length,
        },
        upcomingToday: upcomingToday.map((a) => ({
          id: a.id,
          start: dbToWall(a.start),
          status: a.status,
          patientName: `${a.patient.firstName} ${a.patient.lastName}`.trim(),
          patientPhone: a.patient.phone,
        })),
        recentCancellations: recentCancellations.map((a) => ({
          id: a.id,
          start: dbToWall(a.start),
          patientName: `${a.patient.firstName} ${a.patient.lastName}`.trim(),
          reason: a.cancelReason ?? a.declineReason ?? "Cancelled",
        })),
        checklist,
        completedSteps: checklist.filter((c) => c.done).length,
      };
    }),
);
