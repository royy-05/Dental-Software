import { z } from "zod";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { toTicket } from "@/server/mappers";

const body = z.object({
  reason: z.string().trim().min(5, "Please provide a brief reason for requesting deletion").max(2000),
});

export const POST = handler(
  { summary: "Request clinic workspace deletion (sends a ticket to platform support; owner only with re-auth)", access: { kind: "clinic", permission: "settings:delete_request" }, requireReauth: true, body },
  async ({ clinicId, body, actor }) =>
    withTenant(clinicId, async (tx) => {
      const clinic = await tx.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { name: true, slug: true } });
      const ticket = await tx.ticket.create({
        data: {
          clinicId,
          subject: `Request to delete clinic workspace: ${clinic.name} (${clinic.slug})`,
          category: "billing",
          priority: "high",
          status: "open",
          createdBy: actor.name,
          messages: {
            create: {
              clinicId,
              authorName: actor.name,
              authorRole: actor.role,
              internal: false,
              body: `Clinic owner ${actor.name} requested deletion of clinic workspace "${clinic.name}" (${clinic.slug}).\n\nReason: ${body.reason}`,
            },
          },
        },
        include: { messages: { where: { internal: false }, orderBy: { at: "asc" } } },
      });
      await audit(tx, actor, {
        action: "Requested clinic workspace deletion",
        category: "settings",
        target: clinic.name,
        clinicId,
        after: { ticketId: ticket.id, reason: body.reason },
      });
      return { ok: true, ticket: toTicket(ticket) };
    }),
);
