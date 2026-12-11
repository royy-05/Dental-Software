import { z } from "zod";
import { handler, idParams } from "@/server/http";
import { withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { notFound } from "@/server/errors";
import { toTicket } from "@/server/mappers";

export const POST = handler(
  {
    summary: "Reply to a support ticket (reopens ticket)",
    access: { kind: "clinic", permission: "support:raise" },
    params: idParams("id"),
    body: z.object({ body: z.string().trim().min(1).max(5000) }),
  },
  async ({ clinicId, params, body, actor }) =>
    withTenant(clinicId, async (tx) => {
      const t = await tx.ticket.findUnique({ where: { id: params.id } });
      if (!t || t.clinicId !== clinicId) throw notFound("Ticket");
      const row = await tx.ticket.update({
        where: { id: t.id },
        data: {
          status: "open",
          messages: { create: { clinicId, authorName: actor.name, authorRole: actor.role, body: body.body, internal: false } },
        },
        include: { messages: { where: { internal: false }, orderBy: { at: "asc" } } },
      });
      await audit(tx, actor, { action: "Replied to support ticket", category: "settings", target: t.subject, clinicId });
      return toTicket(row);
    }),
);
