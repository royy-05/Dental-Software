import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { toTicket } from "@/server/mappers";
import { zTicketBody } from "@/lib/schemas";

export const GET = handler(
  { summary: "This clinic's support tickets with non-internal replies", access: { kind: "clinic", permission: "support:raise" } },
  async ({ clinicId }) =>
    withTenant(clinicId, async (tx) => {
      const rows = await tx.ticket.findMany({
        where: { clinicId },
        include: { messages: { where: { internal: false }, orderBy: { at: "asc" } } },
        orderBy: { createdAt: "desc" },
      });
      return rows.map(toTicket);
    }),
);

export const POST = handler(
  { summary: "Raise a support ticket to platform team", access: { kind: "clinic", permission: "support:raise" }, body: zTicketBody },
  async ({ clinicId, body, actor }) =>
    withTenant(clinicId, async (tx) => {
      const t = await tx.ticket.create({
        data: {
          clinicId,
          subject: body.subject,
          category: body.category,
          priority: body.priority,
          status: "open",
          createdBy: actor.name,
          screenshotName: body.screenshotName ?? null,
          messages: {
            create: { clinicId, authorName: actor.name, authorRole: actor.role, body: body.body, internal: false },
          },
        },
        include: { messages: { where: { internal: false }, orderBy: { at: "asc" } } },
      });
      await audit(tx, actor, { action: "Raised support ticket", category: "settings", target: t.subject, clinicId });
      return toTicket(t);
    }),
);
