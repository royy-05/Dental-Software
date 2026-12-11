import { z } from "zod";
import { format } from "date-fns";
import { STATUS_LABELS } from "@/types";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { appointmentListInclude, toAppointment } from "@/server/mappers";
import { listLocations, listProviders, listReasons } from "@/server/services/config";
import { toCsv, maskText } from "@/lib/utils";
import { fromWall } from "@/lib/time";

const query = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.string().max(40).optional(),
  providerId: z.string().max(64).optional(),
  locationId: z.string().max(64).optional(),
  reasonId: z.string().max(64).optional(),
  q: z.string().max(100).optional(),
  hidePhi: z.enum(["1", "0"]).default("0"),
});

export const GET = handler(
  { summary: "CSV export of filtered clinic appointments", access: { kind: "clinic", permission: "appointments:export" }, query },
  async ({ clinicId, query, actor }) =>
    withTenant(clinicId, async (tx) => {
      const where: Record<string, unknown> = { clinicId };
      if (query.from || query.to) {
        where.start = {
          ...(query.from ? { gte: fromWall(`${query.from}T00:00`) } : {}),
          ...(query.to ? { lte: fromWall(`${query.to}T23:59`) } : {}),
        };
      }
      if (query.status && query.status !== "all") where.status = query.status;
      if (query.providerId && query.providerId !== "all") where.providerId = query.providerId;
      if (query.locationId && query.locationId !== "all") where.locationId = query.locationId;
      if (query.reasonId && query.reasonId !== "all") where.reasonId = query.reasonId;
      const search = query.q?.trim().toLowerCase();
      if (search) {
        where.OR = [
          { patient: { firstName: { contains: search, mode: "insensitive" } } },
          { patient: { lastName: { contains: search, mode: "insensitive" } } },
          { patient: { email: { contains: search, mode: "insensitive" } } },
          { patient: { phone: { contains: search, mode: "insensitive" } } },
        ];
      }
      const [rows, providers, reasons, locations] = await Promise.all([
        tx.appointment.findMany({ where, include: appointmentListInclude, orderBy: { start: "desc" }, take: 5000 }),
        listProviders(tx),
        listReasons(tx),
        listLocations(tx),
      ]);
      const pName = (id: string) => providers.find((p) => p.id === id)?.displayName ?? "Unknown";
      const rName = (id: string) => reasons.find((r) => r.id === id)?.name ?? "Unknown";
      const lName = (id?: string) => (id ? locations.find((l) => l.id === id)?.name ?? "" : "");
      const hide = query.hidePhi === "1";
      const list = rows.map((a) => toAppointment(a));
      const csv = toCsv(
        list.map((a) => ({
          date_scheduled: a.createdAt,
          start: a.start,
          end: a.end,
          status: STATUS_LABELS[a.status] ?? a.status,
          patient: maskText(`${a.patient.firstName} ${a.patient.lastName}`.trim(), hide),
          email: maskText(a.patient.email, hide),
          phone: maskText(a.patient.phone, hide),
          patient_type: a.patientType,
          provider: pName(a.providerId),
          location: lName(a.locationId),
          reason: rName(a.reasonId),
          cancel_reason: a.cancelReason ?? a.declineReason ?? "",
        })),
      );
      await audit(tx, actor, {
        action: `Exported ${list.length} appointments (CSV)`,
        category: "export",
        target: "Appointments",
        clinicId,
        details: hide ? "PHI masked" : undefined,
      });
      return new Response(csv, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="appointments-${format(new Date(), "yyyy-MM-dd")}.csv"`,
        },
      });
    }),
);
