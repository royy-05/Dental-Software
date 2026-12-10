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
    description: zText(300),
    category: z.string().trim().min(1).max(60),
    duration: z.number().int().min(5).max(480),
    patientType: z.enum(["new", "existing", "both"]),
    specialty: z.string().trim().min(1).max(40),
    archived: z.boolean(),
  })
  .partial();

export const PATCH = handler(
  { summary: "Edit or archive a global library visit reason", access: { kind: "platform", permission: "libraries:write" }, params: paramsSchema, body: patchSchema },
  async ({ params, body, actor }) =>
    withPlatform(async (tx) => {
      const current = await tx.libraryReason.findUnique({ where: { id: params.id } });
      if (!current) throw notFound("Library reason");

      const row = await tx.libraryReason.update({ where: { id: current.id }, data: body });
      await audit(tx, actor, {
        action: body.archived === true ? "Archived library reason" : body.archived === false ? "Restored library reason" : "Updated library reason",
        category: "library",
        target: row.name,
        before: current,
        after: row,
      });
      return row;
    }),
);

export const DELETE = handler(
  { summary: "Delete a global library visit reason", access: { kind: "platform", permission: "libraries:write" }, params: paramsSchema },
  async ({ params, actor }) =>
    withPlatform(async (tx) => {
      const current = await tx.libraryReason.findUnique({ where: { id: params.id } });
      if (!current) throw notFound("Library reason");
      await tx.libraryReason.delete({ where: { id: current.id } });
      await audit(tx, actor, { action: "Deleted library reason", category: "library", target: current.name, before: current });
      return { ok: true };
    }),
);
