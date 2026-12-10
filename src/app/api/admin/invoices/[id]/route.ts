import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { notFound } from "@/server/errors";
import { toInvoice } from "@/server/mappers";
import { zId, zText } from "@/lib/schemas";

const patchSchema = z.object({
  status: z.enum(["paid", "open", "overdue", "void"]).optional(),
  paidAt: z.string().nullable().optional(),
  dueAt: z.string().optional(),
  amount: z.number().int().min(0).max(10_000_000).optional(),
  currency: z.string().trim().toUpperCase().min(3).max(3).optional(),
  notes: zText(1000).optional(),
});

export const PATCH = handler(
  {
    summary: "Update billing record status, paid date or notes (requires re-auth)",
    access: { kind: "platform", permission: "billing:write" },
    requireReauth: true,
    params: z.object({ id: zId }),
    body: patchSchema,
  },
  async ({ params, body, actor }) =>
    withPlatform(async (tx) => {
      const inv = await tx.invoice.findUnique({ where: { id: params.id } });
      if (!inv) throw notFound("Billing record");

      const nextStatus = body.status ?? inv.status;
      const nextPaidAt =
        body.paidAt !== undefined
          ? body.paidAt
            ? new Date(body.paidAt)
            : null
          : nextStatus === "paid" && !inv.paidAt
            ? new Date()
            : inv.paidAt;

      const row = await tx.invoice.update({
        where: { id: inv.id },
        data: {
          status: nextStatus,
          paidAt: nextPaidAt,
          dueAt: body.dueAt ? new Date(body.dueAt) : undefined,
          amount: body.amount,
          currency: body.currency,
          notes: body.notes,
        },
        include: { clinic: { select: { name: true, slug: true } } },
      });

      await audit(tx, actor, {
        action: body.status === "paid" ? "Marked invoice paid" : "Updated billing record",
        category: "billing",
        target: inv.number,
        clinicId: inv.clinicId,
        before: { status: inv.status, amount: inv.amount, paidAt: inv.paidAt },
        after: { status: row.status, amount: row.amount, paidAt: row.paidAt },
      });

      return { ...toInvoice(row), clinicName: row.clinic.name, clinicSlug: row.clinic.slug };
    }),
);
