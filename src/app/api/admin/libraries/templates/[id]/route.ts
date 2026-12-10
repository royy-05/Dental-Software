import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { notFound } from "@/server/errors";
import { zId, zName, zText } from "@/lib/schemas";

const paramsSchema = z.object({ id: zId });

const patchSchema = z
  .object({
    name: zName(120),
    category: z.string().trim().min(1).max(60),
    subject: zText(200),
    body: zText(10_000),
    enabled: z.boolean(),
    archived: z.boolean(),
  })
  .partial();

export const PATCH = handler(
  { summary: "Edit or archive a global library template", access: { kind: "platform", permission: "libraries:write" }, params: paramsSchema, body: patchSchema },
  async ({ params, body, actor }) =>
    withPlatform(async (tx) => {
      const t = await tx.messageTemplate.findUnique({ where: { id: params.id } });
      if (!t || t.clinicId) throw notFound("Library template");
      const row = await tx.messageTemplate.update({ where: { id: t.id }, data: body });
      await audit(tx, actor, {
        action: body.archived === true ? "Archived library template" : body.archived === false ? "Restored library template" : "Updated library template",
        category: "library",
        target: row.name || row.event,
        before: t,
        after: row,
      });
      return row;
    }),
);

export const DELETE = handler(
  { summary: "Delete a global library template", access: { kind: "platform", permission: "libraries:write" }, params: paramsSchema },
  async ({ params, actor }) =>
    withPlatform(async (tx) => {
      const t = await tx.messageTemplate.findUnique({ where: { id: params.id } });
      if (!t || t.clinicId) throw notFound("Library template");
      await tx.messageTemplate.delete({ where: { id: t.id } });
      await audit(tx, actor, { action: "Deleted library template", category: "library", target: t.name || t.event, before: t });
      return { ok: true };
    }),
);
