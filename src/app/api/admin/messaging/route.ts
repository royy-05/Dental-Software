import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { smtpStatus } from "@/server/messaging/email";
import { audit } from "@/server/audit";
import { notFound } from "@/server/errors";
import { zId, zText } from "@/lib/schemas";

const querySchema = z.object({
  status: z.string().max(20).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const GET = handler(
  { summary: "Messaging status (SMTP/console), editable global email templates and delivery log", access: { kind: "platform", permission: "messaging:write" }, query: querySchema },
  async ({ query }) =>
    withPlatform(async (tx) => {
      const emailWhere: Record<string, unknown> = {};
      if (query.status && query.status !== "all") emailWhere.status = query.status;
      if (query.q) {
        emailWhere.OR = [
          { to: { contains: query.q, mode: "insensitive" } },
          { templateKey: { contains: query.q, mode: "insensitive" } },
          { subject: { contains: query.q, mode: "insensitive" } },
        ];
      }

      const [templates, totalLogs, logs] = await Promise.all([
        tx.messageTemplate.findMany({ where: { clinicId: null, channel: "email", archived: false }, orderBy: [{ category: "asc" }, { event: "asc" }] }),
        tx.emailLog.count({ where: emailWhere }),
        tx.emailLog.findMany({
          where: emailWhere,
          orderBy: { createdAt: "desc" },
          skip: (query.page - 1) * query.limit,
          take: query.limit,
        }),
      ]);

      return {
        smtp: smtpStatus(),
        templates,
        logs: {
          items: logs.map((l) => ({
            id: l.id,
            to: l.to,
            templateKey: l.templateKey,
            subject: l.subject,
            status: l.status,
            provider: l.provider,
            error: l.error,
            attempts: l.attempts,
            createdAt: l.createdAt.toISOString(),
            sentAt: l.sentAt?.toISOString() ?? null,
          })),
          total: totalLogs,
          page: query.page,
          limit: query.limit,
        },
      };
    }),
);

export const PATCH = handler(
  {
    summary: "Edit a global email template directly from the Messaging tab",
    access: { kind: "platform", permission: "messaging:write" },
    body: z.object({ id: zId, subject: zText(200), body: zText(10_000), enabled: z.boolean() }).partial().extend({ id: zId }),
  },
  async ({ body, actor }) =>
    withPlatform(async (tx) => {
      const current = await tx.messageTemplate.findUnique({ where: { id: body.id } });
      if (!current || current.clinicId) throw notFound("Email template");
      const updated = await tx.messageTemplate.update({
        where: { id: current.id },
        data: { subject: body.subject, body: body.body, enabled: body.enabled },
      });
      await audit(tx, actor, {
        action: "Updated email template",
        category: "template",
        target: updated.name || updated.event,
        before: { subject: current.subject, body: current.body, enabled: current.enabled },
        after: { subject: updated.subject, body: updated.body, enabled: updated.enabled },
      });
      return updated;
    }),
);
