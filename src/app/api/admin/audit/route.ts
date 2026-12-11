import { NextResponse } from "next/server";
import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { toAudit } from "@/server/mappers";
import { toCsv } from "@/lib/csv";

const querySchema = z.object({
  user: z.string().trim().max(120).optional(),
  action: z.string().trim().max(120).optional(),
  target: z.string().trim().max(120).optional(),
  category: z.string().max(30).optional(),
  ip: z.string().trim().max(64).optional(),
  clinicId: z.string().max(64).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  q: z.string().trim().max(120).optional(),
  format: z.enum(["json", "csv"]).optional().default("json"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const GET = handler(
  { summary: "Append-only platform audit log with filters and CSV export", access: { kind: "platform", permission: "audit:read" }, query: querySchema },
  async ({ query }) =>
    withPlatform(async (tx) => {
      const andClauses: Record<string, unknown>[] = [];
      if (query.clinicId && query.clinicId !== "all") andClauses.push({ clinicId: query.clinicId });
      if (query.category && query.category !== "all") andClauses.push({ category: query.category });
      if (query.user) andClauses.push({ actorName: { contains: query.user, mode: "insensitive" } });
      if (query.action) andClauses.push({ action: { contains: query.action, mode: "insensitive" } });
      if (query.target) andClauses.push({ target: { contains: query.target, mode: "insensitive" } });
      if (query.ip) andClauses.push({ ip: { contains: query.ip, mode: "insensitive" } });
      if (query.from) andClauses.push({ at: { gte: new Date(`${query.from}T00:00:00.000Z`) } });
      if (query.to) andClauses.push({ at: { lte: new Date(`${query.to}T23:59:59.999Z`) } });
      if (query.q) {
        andClauses.push({
          OR: [
            { action: { contains: query.q, mode: "insensitive" } },
            { actorName: { contains: query.q, mode: "insensitive" } },
            { target: { contains: query.q, mode: "insensitive" } },
            { details: { contains: query.q, mode: "insensitive" } },
            { ip: { contains: query.q, mode: "insensitive" } },
          ],
        });
      }

      const where = andClauses.length ? { AND: andClauses } : {};

      const [total, rows] = await Promise.all([
        tx.auditLog.count({ where }),
        query.format === "csv"
          ? tx.auditLog.findMany({ where, orderBy: { at: "desc" }, take: 5000 })
          : tx.auditLog.findMany({ where, orderBy: { at: "desc" }, skip: (query.page - 1) * query.limit, take: query.limit }),
      ]);

      const items = rows.map(toAudit);

      if (query.format === "csv") {
        const csv = toCsv(
          ["Time", "Actor", "Role", "Category", "Action", "Target", "IP", "User Agent", "Details"],
          items.map((a) => [a.at, a.actorName, a.actorRole, a.category, a.action, a.target, a.ip, a.userAgent ?? "", a.details ?? ""]),
        );
        return new NextResponse(csv, {
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": 'attachment; filename="kivi-audit-log.csv"',
          },
        });
      }

      return { items, total, page: query.page, limit: query.limit };
    }),
);
