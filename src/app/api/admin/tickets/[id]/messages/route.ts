import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { notFound } from "@/server/errors";
import { toTicket } from "@/server/mappers";
import { dispatchEmailJobs, queuePlatformEmail } from "@/server/messaging/templates";
import { zId } from "@/lib/schemas";

export const POST = handler(
  {
    summary: "Post an internal support note or send an email reply to the clinic",
    access: { kind: "platform", permission: "support:write" },
    params: z.object({ id: zId }),
    body: z.object({
      body: z.string().trim().min(1).max(5000),
      internal: z.boolean().default(false),
      status: z.enum(["open", "pending", "resolved", "closed"]).optional(),
    }),
  },
  async ({ params, body, actor }) => {
    let emailLogId: string | null = null;

    const ticket = await withPlatform(async (tx) => {
      const t = await tx.ticket.findUnique({ where: { id: params.id }, include: { clinic: true } });
      if (!t) throw notFound("Ticket");

      let emailedTo: string | null = null;
      if (!body.internal) {
        let recipient = t.clinic.email.trim();
        if (!recipient && t.clinic.ownerUserId) {
          const owner = await tx.user.findUnique({ where: { id: t.clinic.ownerUserId }, select: { email: true } });
          recipient = owner?.email ?? "";
        }
        if (recipient) {
          emailedTo = recipient;
          emailLogId = await queuePlatformEmail(tx, {
            to: recipient,
            clinicId: t.clinicId,
            template: {
              key: "ticket_reply",
              clinicName: t.clinic.name,
              subject: t.subject,
              replyAuthor: actor.name,
              body: body.body,
            },
          });
        }
      }

      const row = await tx.ticket.update({
        where: { id: t.id },
        data: {
          status: body.status ?? (body.internal ? t.status : "pending"),
          firstResponseAt: body.internal ? t.firstResponseAt : t.firstResponseAt ?? new Date(),
          assigneeId: t.assigneeId ?? actor.id,
          assigneeName: t.assigneeName ?? actor.name,
          messages: {
            create: {
              clinicId: t.clinicId,
              authorName: actor.name,
              authorRole: actor.role,
              body: body.body,
              internal: body.internal,
              emailedTo,
            },
          },
        },
        include: {
          messages: { orderBy: { at: "asc" } },
          clinic: { select: { name: true, slug: true, email: true } },
        },
      });

      await audit(tx, actor, {
        action: body.internal ? "Added internal ticket note" : "Replied to support ticket by email",
        category: "support",
        target: t.subject,
        clinicId: t.clinicId,
        after: { internal: body.internal, emailedTo },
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
    });

    if (emailLogId) await dispatchEmailJobs([emailLogId]);
    return ticket;
  },
);
