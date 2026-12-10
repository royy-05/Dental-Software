import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { notFound } from "@/server/errors";
import { zId, zName } from "@/lib/schemas";

const paramsSchema = z.object({ id: zId });

export const PATCH = handler(
  {
    summary: "Edit, categorize or archive a master insurance carrier",
    access: { kind: "platform", permission: "libraries:write" },
    params: paramsSchema,
    body: z
      .object({
        name: zName(120),
        category: z.string().trim().min(1).max(60),
        archived: z.boolean(),
      })
      .partial(),
  },
  async ({ params, body, actor }) =>
    withPlatform(async (tx) => {
      const c = await tx.insuranceCarrier.findUnique({ where: { id: params.id } });
      if (!c) throw notFound("Carrier");
      const row = await tx.insuranceCarrier.update({ where: { id: c.id }, data: body });
      if (body.name && body.name !== c.name) {
        await tx.clinicInsurance.updateMany({ where: { carrierId: c.id }, data: { name: body.name } });
      }
      await audit(tx, actor, {
        action: body.archived === true ? "Archived insurance carrier" : body.archived === false ? "Restored insurance carrier" : "Updated insurance carrier",
        category: "library",
        target: row.name,
        before: c,
        after: row,
      });
      return row;
    }),
);

export const DELETE = handler(
  { summary: "Delete a master insurance carrier", access: { kind: "platform", permission: "libraries:write" }, params: paramsSchema },
  async ({ params, actor }) =>
    withPlatform(async (tx) => {
      const c = await tx.insuranceCarrier.findUnique({ where: { id: params.id } });
      if (!c) throw notFound("Carrier");
      await tx.clinicInsurance.updateMany({ where: { carrierId: c.id }, data: { carrierId: null, custom: true } });
      await tx.insuranceCarrier.delete({ where: { id: c.id } });
      await audit(tx, actor, { action: "Deleted insurance carrier", category: "library", target: c.name, before: c });
      return { ok: true };
    }),
);
