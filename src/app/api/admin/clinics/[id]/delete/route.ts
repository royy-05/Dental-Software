import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { notFound } from "@/server/errors";
import { zId } from "@/lib/schemas";

export const POST = handler(
  {
    summary: "Soft delete a clinic (restorable for 30 days; requires re-authentication)",
    access: { kind: "platform", permission: "clinics:delete" },
    requireReauth: true,
    params: z.object({ id: zId }),
  },
  async ({ params, actor }) =>
    withPlatform(async (tx) => {
      const c = await tx.clinic.findUnique({ where: { id: params.id } });
      if (!c) throw notFound("Clinic");
      const deletedAt = new Date();
      await tx.clinic.update({ where: { id: c.id }, data: { deletedAt } });
      await audit(tx, actor, {
        action: "Soft-deleted clinic",
        category: "clinic",
        target: c.name,
        clinicId: c.id,
        before: { deletedAt: c.deletedAt?.toISOString() ?? null },
        after: { deletedAt: deletedAt.toISOString() },
      });
      return { ok: true };
    }),
);
