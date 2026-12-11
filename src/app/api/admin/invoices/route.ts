import { NextResponse } from "next/server";
import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { notFound } from "@/server/errors";
import { toInvoice } from "@/server/mappers";
import { toCsv } from "@/lib/csv";
import { zId, zText } from "@/lib/schemas";

const querySchema = z.object({
  status: z.enum(["all", "open", "paid", "overdue", "void"]).optional().default("all"),
  clinicId: z.string().max(64).optional(),
  format: z.enum(["json", "csv"]).optional().default("json"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const GET = handler(
  { summary: "List billing records across clinics with overdue filter and CSV export", access: { kind: "platform", permission: "billing:read" }, query: querySchema },
  async ({ query }) =>
    withPlatform(async (tx) => {
      const where: Record<string, unknown> = {};
      if (query.clinicId && query.clinicId !== "all") where.clinicId = query.clinicId;
      if (query.status === "overdue") {
        where.OR = [{ status: "overdue" }, { status: "open", dueAt: { lt: new Date() } }];
      } else if (query.status !== "all") {
        where.status = query.status;
      }

      const [total, rows] = await Promise.all([
        tx.invoice.count({ where }),
        query.format === "csv"
          ? tx.invoice.findMany({
              where,
              include: { clinic: { select: { id: true, name: true, slug: true } } },
              orderBy: { issuedAt: "desc" },
              take: 2000,
            })
          : tx.invoice.findMany({
              where,
              include: { clinic: { select: { id: true, name: true, slug: true } } },
              orderBy: { issuedAt: "desc" },
              skip: (query.page - 1) * query.limit,
              take: query.limit,
            }),
      ]);

      const nowMs = Date.now();
      const items = rows.map((row) => ({
        ...toInvoice(row),
        isOverdue: row.status === "overdue" || (row.status === "open" && row.dueAt.getTime() < nowMs),
        clinicName: row.clinic.name,
        clinicSlug: row.clinic.slug,
      }));

      if (query.format === "csv") {
        const csv = toCsv(
          ["Invoice Number", "Clinic", "Amount", "Currency", "Status", "Issued At", "Due At", "Paid At", "Notes"],
          items.map((i) => [
            i.number,
            i.clinicName,
            i.amount,
            i.currency ?? "USD",
            i.isOverdue && i.status === "open" ? "overdue" : i.status,
            i.issuedAt,
            i.dueAt,
            i.paidAt ?? "",
            i.notes ?? "",
          ]),
        );
        return new NextResponse(csv, {
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": 'attachment; filename="kivi-billing-records.csv"',
          },
        });
      }

      return { items, total, page: query.page, limit: query.limit };
    }),
);

const createSchema = z.object({
  clinicId: zId,
  number: z.string().trim().min(3).max(40).optional(),
  amount: z.number().int().min(0).max(10_000_000),
  currency: z.string().trim().toUpperCase().min(3).max(3).default("USD"),
  dueAt: z.string().optional(),
  dueInDays: z.number().int().min(0).max(365).default(14),
  status: z.enum(["open", "paid", "overdue", "void"]).default("open"),
  notes: zText(1000).optional().default(""),
});

export const POST = handler(
  {
    summary: "Create a manual billing record for a clinic",
    access: { kind: "platform", permission: "billing:write" },
    requireReauth: true,
    body: createSchema,
  },
  async ({ body, actor }) =>
    withPlatform(async (tx) => {
      const clinic = await tx.clinic.findUnique({ where: { id: body.clinicId } });
      if (!clinic) throw notFound("Clinic");

      const now = new Date();
      const count = await tx.invoice.count();
      const number = body.number || `INV-${now.getFullYear()}-${String(count + 1).padStart(4, "0")}`;
      const dueAt = body.dueAt ? new Date(body.dueAt) : new Date(now.getTime() + body.dueInDays * 86_400_000);
      const paidAt = body.status === "paid" ? now : null;

      const inv = await tx.invoice.create({
        data: {
          clinicId: clinic.id,
          number,
          amount: body.amount,
          currency: body.currency,
          issuedAt: now,
          dueAt,
          paidAt,
          status: body.status,
          notes: body.notes ?? "",
        },
        include: { clinic: { select: { name: true, slug: true } } },
      });

      await audit(tx, actor, {
        action: "Created billing record",
        category: "billing",
        target: inv.number,
        clinicId: clinic.id,
        after: { number: inv.number, amount: inv.amount, currency: inv.currency, status: inv.status },
      });

      return { ...toInvoice(inv), clinicName: inv.clinic.name, clinicSlug: inv.clinic.slug };
    }),
);
