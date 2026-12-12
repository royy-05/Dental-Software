import { z } from "zod";
import { handler, idParams } from "@/server/http";
import { withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { notFound } from "@/server/errors";
import { appointmentInclude, json, normalizePatientInsurance, toAppointment } from "@/server/mappers";
import { zDay, zEmail, zName, zPhone, zText } from "@/lib/schemas";

const params = idParams("id");

export const GET = handler(
  { summary: "View patient profile, visit history and upcoming appointments (audited)", access: { kind: "clinic", permission: "patients:view" }, params },
  async ({ clinicId, params, actor }) =>
    withTenant(clinicId, async (tx) => {
      const p = await tx.patient.findUnique({
        where: { id: params.id },
        include: {
          appointments: {
            include: { ...appointmentInclude, location: { select: { name: true } } },
            orderBy: { start: "desc" },
          },
        },
      });
      if (!p) throw notFound("Patient");

      const [providers, reasons] = await Promise.all([
        tx.provider.findMany({ select: { id: true, displayName: true } }),
        tx.reason.findMany({ select: { id: true, name: true } }),
      ]);

      await audit(tx, actor, {
        action: "Viewed patient profile",
        category: "phi_access",
        target: `${p.firstName} ${p.lastName}`,
        clinicId,
      });

      const mapped = p.appointments.map((a) => ({
        ...toAppointment(a),
        providerName: providers.find((pr) => pr.id === a.providerId)?.displayName ?? "Provider",
        reasonName: reasons.find((r) => r.id === a.reasonId)?.name ?? "Visit",
        locationName: a.location?.name ?? undefined,
      }));

      const nowIso = new Date().toISOString().slice(0, 16);
      const upcoming = mapped.filter((a) => a.start >= nowIso && !["cancelled", "declined"].includes(a.status));
      const history = mapped.filter((a) => a.start < nowIso || ["cancelled", "declined"].includes(a.status));

      return {
        id: p.id,
        firstName: p.firstName,
        lastName: p.lastName,
        dob: p.dob,
        phone: p.phone,
        email: p.email,
        gender: p.gender,
        notes: p.notes,
        insurance: normalizePatientInsurance(p.insurance),
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
        archivedAt: p.archivedAt?.toISOString() ?? null,
        appointments: mapped,
        upcoming,
        history,
      };
    }),
);

const patchSchema = z
  .object({
    firstName: zName(80),
    lastName: zName(80),
    dob: zDay,
    email: zEmail.or(z.literal("")),
    phone: zPhone.or(z.literal("")),
    gender: zText(30),
    notes: zText(2000),
    insurance: z.object({
      carrier: zText(120).optional(),
      carrierName: zText(120).optional(),
      memberId: zText(100).optional(),
      selfPay: z.boolean().optional(),
    }),
  })
  .partial();

export const PATCH = handler(
  { summary: "Edit patient basic info, notes or insurance", access: { kind: "clinic", permission: "patients:edit" }, params, body: patchSchema },
  async ({ clinicId, params, body, actor }) =>
    withTenant(clinicId, async (tx) => {
      const current = await tx.patient.findUnique({ where: { id: params.id } });
      if (!current) throw notFound("Patient");

      const row = await tx.patient.update({
        where: { id: current.id },
        data: {
          firstName: body.firstName?.trim(),
          lastName: body.lastName?.trim(),
          dob: body.dob,
          email: body.email !== undefined ? body.email.trim().toLowerCase() : undefined,
          phone: body.phone !== undefined ? body.phone.trim() : undefined,
          gender: body.gender,
          notes: body.notes,
          insurance: body.insurance ? json(normalizePatientInsurance(body.insurance)) : undefined,
        },
      });

      await audit(tx, actor, {
        action: `Updated patient ${row.firstName} ${row.lastName}`,
        category: "phi_access",
        target: row.id,
        clinicId,
        before: { firstName: current.firstName, lastName: current.lastName, phone: current.phone, email: current.email },
        after: { firstName: row.firstName, lastName: row.lastName, phone: row.phone, email: row.email },
      });

      return {
        id: row.id,
        firstName: row.firstName,
        lastName: row.lastName,
        dob: row.dob,
        phone: row.phone,
        email: row.email,
        gender: row.gender,
        notes: row.notes,
        insurance: normalizePatientInsurance(row.insurance),
        archivedAt: row.archivedAt?.toISOString() ?? null,
      };
    }),
);

export const DELETE = handler(
  { summary: "Soft delete a clinic patient record (owner or manager only)", access: { kind: "clinic", permission: "patients:delete" }, params },
  async ({ clinicId, params, actor }) =>
    withTenant(clinicId, async (tx) => {
      const p = await tx.patient.findUnique({ where: { id: params.id } });
      if (!p) throw notFound("Patient");
      const now = new Date();
      await tx.patient.update({ where: { id: p.id }, data: { archivedAt: now } });
      await audit(tx, actor, {
        action: `Soft deleted patient ${p.firstName} ${p.lastName}`,
        category: "settings",
        target: p.id,
        clinicId,
        before: { archivedAt: null },
        after: { archivedAt: now.toISOString() },
      });
      return { ok: true };
    }),
);
