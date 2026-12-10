import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { notFound } from "@/server/errors";
import { toGroup } from "@/server/mappers";
import { zId, zName } from "@/lib/schemas";

export const GET = handler(
  { summary: "Clinic groups (multi-location chains) with contact info and clinics", access: { kind: "platform", permission: "clinics:read" } },
  async () =>
    withPlatform(async (tx) => {
      const groups = await tx.clinicGroup.findMany({
        include: { clinics: { select: { id: true } }, users: { select: { id: true, name: true, email: true } } },
        orderBy: { name: "asc" },
      });
      return groups.map((g) => ({ ...toGroup(g), users: g.users }));
    }),
);

export const POST = handler(
  {
    summary: "Create a clinic group for a multi-location chain",
    access: { kind: "platform", permission: "groups:write" },
    body: z.object({
      name: zName(),
      ownerUserId: zId.optional(),
      contactEmail: z.string().trim().email().or(z.literal("")).default(""),
      contactPhone: z.string().trim().max(40).default(""),
      clinicIds: z.array(zId).max(200).default([]),
    }),
  },
  async ({ body, actor }) =>
    withPlatform(async (tx) => {
      const g = await tx.clinicGroup.create({
        data: {
          name: body.name,
          ownerUserId: body.ownerUserId ?? null,
          contactEmail: body.contactEmail,
          contactPhone: body.contactPhone,
        },
      });
      if (body.clinicIds.length) {
        await tx.clinic.updateMany({ where: { id: { in: body.clinicIds } }, data: { groupId: g.id } });
      }
      await audit(tx, actor, {
        action: "Created clinic group",
        category: "clinic",
        target: g.name,
        after: { name: g.name, contactEmail: body.contactEmail, clinicCount: body.clinicIds.length },
      });
      return toGroup(await tx.clinicGroup.findUniqueOrThrow({ where: { id: g.id }, include: { clinics: { select: { id: true } } } }));
    }),
);

export const PATCH = handler(
  {
    summary: "Update group metadata or clinic membership",
    access: { kind: "platform", permission: "groups:write" },
    body: z.object({
      id: zId,
      name: zName().optional(),
      contactEmail: z.string().trim().email().or(z.literal("")).optional(),
      contactPhone: z.string().trim().max(40).optional(),
      clinicIds: z.array(zId).max(200).optional(),
    }),
  },
  async ({ body, actor }) =>
    withPlatform(async (tx) => {
      const current = await tx.clinicGroup.findUnique({ where: { id: body.id }, include: { clinics: { select: { id: true } } } });
      if (!current) throw notFound("Clinic group");
      await tx.clinicGroup.update({
        where: { id: body.id },
        data: {
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.contactEmail !== undefined ? { contactEmail: body.contactEmail } : {}),
          ...(body.contactPhone !== undefined ? { contactPhone: body.contactPhone } : {}),
        },
      });
      if (body.clinicIds) {
        await tx.clinic.updateMany({ where: { groupId: body.id }, data: { groupId: null } });
        if (body.clinicIds.length) {
          await tx.clinic.updateMany({ where: { id: { in: body.clinicIds } }, data: { groupId: body.id } });
        }
      }
      await audit(tx, actor, {
        action: "Updated clinic group",
        category: "clinic",
        target: body.name ?? current.name,
        before: { name: current.name, clinicIds: current.clinics.map((c) => c.id) },
        after: { name: body.name ?? current.name, clinicIds: body.clinicIds ?? current.clinics.map((c) => c.id) },
      });
      return toGroup(await tx.clinicGroup.findUniqueOrThrow({ where: { id: body.id }, include: { clinics: { select: { id: true } } } }));
    }),
);
