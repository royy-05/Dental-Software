import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { notFound } from "@/server/errors";
import { toTicket } from "@/server/mappers";
import { zId, zTicketPriority } from "@/lib/schemas";

const querySchema = z.object({
  status: z.string().max(20).optional(),
  priority: z.string().max(20).optional(),
  clinicId: z.string().max(64).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const GET = handler(
  { summary: "List clinic support tickets with assignees and message threads", access: { kind: "platform", permission: "support:read" }, query: querySchema },
  async ({ query }) =>
    withPlatform(async (tx) => {
      const where: Record<string, unknown> = {};
      if (query.status && query.status !== "all") where.status = query.status;
      if (query.priority && query.priority !== "all") where.priority = query.priority;
      if (query.clinicId && query.clinicId !== "all") where.clinicId = query.clinicId;
      if (query.q) {
        where.OR = [{ subject: { contains: query.q, mode: "insensitive" } }, { createdBy: { contains: query.q, mode: "insensitive" } }];
      }

      const [total, rows, clinics, agents] = await Promise.all([
        tx.ticket.count({ where }),
        tx.ticket.findMany({
          where,
          include: {
            messages: { orderBy: { at: "asc" } },
            clinic: { select: { id: true, name: true, slug: true, email: true } },
          },
          orderBy: { createdAt: "desc" },
          skip: (query.page - 1) * query.limit,
          take: query.limit,
        }),
        tx.clinic.findMany({ where: { deletedAt: null }, select: { id: true, name: true, slug: true, email: true }, orderBy: { name: "asc" } }),
        tx.user.findMany({
          where: { platformRole: { in: ["super_admin", "support_agent"] }, active: true },
          select: { id: true, name: true, platformRole: true },
          orderBy: { name: "asc" },
        }),
      ]);

      return {
        items: rows.map((row) => ({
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
        })),
        total,
        page: query.page,
        limit: query.limit,
        clinics,
        agents,
      };
    }),
);

const createSchema = z.object({
  clinicId: zId,
  subject: z.string().trim().min(4).max(200),
  category: z.enum(["bug", "question", "billing", "feature_request", "integrations", "other"]).default("question"),
  priority: zTicketPriority.default("normal"),
  body: z.string().trim().min(4).max(5000),
  assigneeId: zId.nullable().optional(),
});

export const POST = handler(
  { summary: "Create a support ticket on behalf of a clinic", access: { kind: "platform", permission: "support:write" }, body: createSchema },
  async ({ body, actor }) =>
    withPlatform(async (tx) => {
      const clinic = await tx.clinic.findUnique({ where: { id: body.clinicId } });
      if (!clinic || clinic.deletedAt) throw notFound("Clinic");

      let assigneeName: string | null = null;
      if (body.assigneeId) {
        const assignee = await tx.user.findUnique({ where: { id: body.assigneeId }, select: { name: true } });
        assigneeName = assignee?.name ?? null;
      }

      const row = await tx.ticket.create({
        data: {
          clinicId: clinic.id,
          subject: body.subject,
          category: body.category,
          priority: body.priority,
          status: "open",
          createdBy: `${actor.name} (on behalf of ${clinic.name})`,
          assigneeId: body.assigneeId ?? actor.id,
          assigneeName: assigneeName ?? actor.name,
          messages: {
            create: {
              clinicId: clinic.id,
              authorName: actor.name,
              authorRole: actor.role,
              body: body.body,
              internal: false,
            },
          },
        },
        include: {
          messages: { orderBy: { at: "asc" } },
          clinic: { select: { name: true, slug: true, email: true } },
        },
      });

      await audit(tx, actor, {
        action: "Created support ticket",
        category: "support",
        target: `${clinic.name}: ${row.subject}`,
        clinicId: clinic.id,
        after: { id: row.id, priority: row.priority, status: row.status },
      });

      return {
        ...toTicket(row),
        assigneeName: row.assigneeName ?? undefined,
        clinicName: row.clinic.name,
        clinicSlug: row.clinic.slug,
        clinicEmail: row.clinic.email,
      };
    }),
);
