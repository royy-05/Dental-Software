import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { notFound } from "@/server/errors";
import { toTicket } from "@/server/mappers";
import { zId, zTicketPriority, zTicketStatus } from "@/lib/schemas";

export const PATCH = handler(
  {
    summary: "Update ticket status, priority or assignee",
    access: { kind: "platform", permission: "support:write" },
    params: z.object({ id: zId }),
    body: z.object({
      status: zTicketStatus.optional(),
      priority: zTicketPriority.optional(),
      assigneeId: zId.nullable().optional(),
    }),
  },
  async ({ params, body, actor }) =>
    withPlatform(async (tx) => {
      const t = await tx.ticket.findUnique({ where: { id: params.id } });
      if (!t) throw notFound("Ticket");

      let assigneeName = t.assigneeName;
      if (body.assigneeId !== undefined) {
        if (body.assigneeId === null) {
          assigneeName = null;
        } else {
          const agent = await tx.user.findUnique({ where: { id: body.assigneeId }, select: { name: true } });
          assigneeName = agent?.name ?? null;
        }
      }

      const row = await tx.ticket.update({
        where: { id: t.id },
        data: {
          status: body.status,
          priority: body.priority,
          assigneeId: body.assigneeId === undefined ? undefined : body.assigneeId,
          assigneeName: body.assigneeId === undefined ? undefined : assigneeName,
        },
        include: {
          messages: { orderBy: { at: "asc" } },
          clinic: { select: { name: true, slug: true, email: true } },
        },
      });

      await audit(tx, actor, {
        action: "Updated support ticket",
        category: "support",
        target: row.subject,
        clinicId: row.clinicId,
        before: { status: t.status, priority: t.priority, assigneeId: t.assigneeId },
        after: { status: row.status, priority: row.priority, assigneeId: row.assigneeId },
      });

      return {
        ...toTicket(row),
        assigneeName: row.assigneeName ?? undefined,
        clinicName: row.clinic.name,
        clinicSlug: row.clinic.slug,
        clinicEmail: row.clinic.email,
        messages: row.messages.map((m) => ({
          id: m.id,
          at: m.at.toISOString(),
          authorName: m.authorName,
          authorRole: m.authorRole,
          body: m.body,
          internal: m.internal,
          emailedTo: m.emailedTo ?? undefined,
        })),
      };
    }),
);
