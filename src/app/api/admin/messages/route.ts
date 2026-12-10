import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";

const querySchema = z.object({
  status: z.string().max(20).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const GET = handler(
  { summary: "Email delivery logs across the platform", access: { kind: "platform", permission: "messaging:write" }, query: querySchema },
  async ({ query }) =>
    withPlatform(async (tx) => {
      const where: Record<string, unknown> = {};
      if (query.status && query.status !== "all") where.status = query.status;
      if (query.q) {
        where.OR = [
          { to: { contains: query.q, mode: "insensitive" } },
          { templateKey: { contains: query.q, mode: "insensitive" } },
          { subject: { contains: query.q, mode: "insensitive" } },
        ];
      }
      const [total, items] = await Promise.all([
        tx.emailLog.count({ where }),
        tx.emailLog.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip: (query.page - 1) * query.limit,
          take: query.limit,
        }),
      ]);
      return {
        items: items.map((l) => ({
          id: l.id,
          clinicId: l.clinicId,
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
        total,
        page: query.page,
        limit: query.limit,
      };
    }),
);
