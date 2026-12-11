import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform, withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { badRequest } from "@/server/errors";
import { json, toClinicInsurance } from "@/server/mappers";
import { zId, zName } from "@/lib/schemas";

export const GET = handler(
  { summary: "Accepted clinic carriers, self-pay setting and global platform carrier catalog", access: { kind: "clinic", permission: "insurances:manage" } },
  async ({ clinicId }) => {
    const carriers = await withPlatform((tx) => tx.insuranceCarrier.findMany({ where: { archived: false }, orderBy: { name: "asc" } }));
    return withTenant(clinicId, async (tx) => {
      const [clinic, insurances] = await Promise.all([
        tx.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { insuranceSettings: true } }),
        tx.clinicInsurance.findMany({ orderBy: { name: "asc" } }),
      ]);
      const insSettings = (clinic.insuranceSettings as { acceptOtherInsurance?: boolean }) ?? {};
      return {
        selfPayAccepted: insSettings.acceptOtherInsurance ?? true,
        insurances: insurances.map(toClinicInsurance),
        carriers,
      };
    });
  },
);

export const POST = handler(
  {
    summary: "Add carriers from the platform library or custom carriers",
    access: { kind: "clinic", permission: "insurances:manage" },
    body: z.object({ carrierIds: z.array(zId).max(100).default([]), customNames: z.array(zName(120)).max(100).default([]) }),
  },
  async ({ clinicId, body, actor }) => {
    if (!body.carrierIds.length && !body.customNames.length) throw badRequest("Choose at least one carrier.");
    const master = body.carrierIds.length
      ? await withPlatform((tx) => tx.insuranceCarrier.findMany({ where: { id: { in: body.carrierIds }, archived: false } }))
      : [];

    return withTenant(clinicId, async (tx) => {
      const existing = await tx.clinicInsurance.findMany({ select: { carrierId: true, name: true } });
      const haveNames = new Set(existing.map((e) => e.name.toLowerCase()));
      const haveIds = new Set(existing.map((e) => e.carrierId));
      const rows = [
        ...master.filter((c) => !haveIds.has(c.id)).map((c) => ({ clinicId, carrierId: c.id, name: c.name, status: "in_network", custom: false })),
        ...body.customNames
          .filter((n) => (haveNames.has(n.toLowerCase()) ? false : (haveNames.add(n.toLowerCase()), true)))
          .map((n) => ({ clinicId, carrierId: null, name: n, status: "in_network", custom: true })),
      ];
      if (rows.length) await tx.clinicInsurance.createMany({ data: rows });
      await audit(tx, actor, { action: `Added ${rows.length} insurance carrier(s)`, category: "settings", target: "Insurances", clinicId });
      return (await tx.clinicInsurance.findMany({ orderBy: { name: "asc" } })).map(toClinicInsurance);
    });
  },
);

export const PATCH = handler(
  {
    summary: "Toggle self-pay acceptance option",
    access: { kind: "clinic", permission: "insurances:manage" },
    body: z.object({ selfPayAccepted: z.boolean() }),
  },
  async ({ clinicId, body, actor }) =>
    withTenant(clinicId, async (tx) => {
      const clinic = await tx.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { insuranceSettings: true } });
      const next = { ...(clinic.insuranceSettings as Record<string, unknown>), acceptOtherInsurance: body.selfPayAccepted };
      await tx.clinic.update({ where: { id: clinicId }, data: { insuranceSettings: json(next) } });
      await audit(tx, actor, { action: `${body.selfPayAccepted ? "Enabled" : "Disabled"} self-pay option`, category: "settings", target: "Insurances", clinicId });
      return { selfPayAccepted: body.selfPayAccepted };
    }),
);
