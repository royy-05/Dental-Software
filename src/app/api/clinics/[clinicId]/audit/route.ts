import { z } from "zod";
import { format } from "date-fns";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { toAudit } from "@/server/mappers";
import { toCsv } from "@/lib/utils";

const query = z.object({
  category: z.string().max(40).optional(),
  q: z.string().max(100).optional(),
  from: z.string().max(30).optional(),
  to: z.string().max(30).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(30),
  format: z.enum(["json", "csv"]).default("json"),
});

export const GET = handler(
  { summary: "Clinic audit log with filters, pagination and CSV export", access: { kind: "clinic", permission: "audit:read" }, query },
  async ({ clinicId, query, actor }) =>
    withTenant(clinicId, async (tx) => {
      const where: Record<string, unknown> = { clinicId };
      if (query.category && query.category !== "all") where.category = query.category;
      if (query.from || query.to) {
        where.at = {
          ...(query.from ? { gte: new Date(`${query.from}T00:00:00Z`) } : {}),
          ...(query.to ? { lte: new Date(`${query.to}T23:59:59Z`) } : {}),
        };
      }
      const q = query.q?.trim();
      if (q) {
        where.OR = [
          { action: { contains: q, mode: "insensitive" } },
          { actorName: { contains: q, mode: "insensitive" } },
          { target: { contains: q, mode: "insensitive" } },
        ];
      }
      if (query.format === "csv") {
        const rows = await tx.auditLog.findMany({ where, orderBy: { at: "desc" }, take: 2000 });
        await audit(tx, actor, { action: `Exported ${rows.length} clinic audit rows`, category: "export", target: "Clinic audit log", clinicId });
        const csv = toCsv(
          rows.map((r) => ({
            time: r.at.toISOString(),
            actor: r.actorName,
            role: r.actorRole,
            category: r.category,
            action: r.action,
            target: r.target,
            ip: r.ip,
          })),
        );
        return new Response(csv, {
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": `attachment; filename="clinic-audit-${format(new Date(), "yyyy-MM-dd")}.csv"`,
          },
        });
      }
      const [total, rows] = await Promise.all([
        tx.auditLog.count({ where }),
        tx.auditLog.findMany({
          where,
          orderBy: { at: "desc" },
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
        }),
      ]);
      return { total, page: query.page, pageSize: query.pageSize, entries: rows.map(toAudit) };
    }),
);
