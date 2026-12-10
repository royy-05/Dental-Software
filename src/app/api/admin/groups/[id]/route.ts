import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { notFound } from "@/server/errors";
import { toGroup } from "@/server/mappers";
import { zId, zName } from "@/lib/schemas";

const params = z.object({ id: zId });

export const PATCH = handler(
  {
    summary: "Edit a clinic group and assign or remove its locations",
    access: { kind: "platform", permission: "groups:write" },
    params,
    body: z
      .object({
        name: zName(),
        ownerUserId: zId.nullable(),
        contactEmail: z.string().trim().email().or(z.literal("")),
        contactPhone: z.string().trim().max(40),
        clinicIds: z.array(zId).max(200),
      })
      .partial(),
  },
  async ({ params, body, actor }) =>
    withPlatform(async (tx) => {
      const current = await tx.clinicGroup.findUnique({ where: { id: params.id }, include: { clinics: { select: { id: true } } } });
      if (!current) throw notFound("Clinic group");
      await tx.clinicGroup.update({
        where: { id: params.id },
        data: {
          name: body.name,
          ownerUserId: body.ownerUserId === undefined ? undefined : body.ownerUserId,
          contactEmail: body.contactEmail,
          contactPhone: body.contactPhone,
        },
      });
      if (body.clinicIds) {
        await tx.clinic.updateMany({ where: { groupId: params.id }, data: { groupId: null } });
        if (body.clinicIds.length) await tx.clinic.updateMany({ where: { id: { in: body.clinicIds } }, data: { groupId: params.id } });
      }
      await audit(tx, actor, {
        action: "Updated clinic group",
        category: "clinic",
        target: body.name ?? current.name,
        before: { name: current.name, contactEmail: current.contactEmail },
        after: { name: body.name ?? current.name, contactEmail: body.contactEmail ?? current.contactEmail },
      });
      return toGroup(await tx.clinicGroup.findUniqueOrThrow({ where: { id: params.id }, include: { clinics: { select: { id: true } } } }));
    }),
);

export const DELETE = handler(
  { summary: "Delete a clinic group (detaches clinics first)", access: { kind: "platform", permission: "groups:write" }, params },
  async ({ params, actor }) =>
    withPlatform(async (tx) => {
      const current = await tx.clinicGroup.findUnique({ where: { id: params.id } });
      if (!current) throw notFound("Clinic group");
      await tx.clinic.updateMany({ where: { groupId: params.id }, data: { groupId: null } });
      await tx.clinicGroup.delete({ where: { id: params.id } });
      await audit(tx, actor, { action: "Deleted clinic group", category: "clinic", target: current.name });
      return { ok: true };
    }),
);
