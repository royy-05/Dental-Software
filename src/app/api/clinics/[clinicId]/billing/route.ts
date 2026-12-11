import { handler } from "@/server/http";
import { withPlatform, withTenant } from "@/server/db";
import { toInvoice } from "@/server/mappers";

export const GET = handler(
  { summary: "View clinic plan and invoices (read-only)", access: { kind: "clinic", permission: "billing:view" } },
  async ({ clinicId }) => {
    const { clinic, invoices } = await withTenant(clinicId, async (tx) => {
      const [clinic, invoices] = await Promise.all([
        tx.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { planId: true, currency: true, status: true } }),
        tx.invoice.findMany({ where: { clinicId }, orderBy: { issuedAt: "desc" } }),
      ]);
      return { clinic, invoices };
    });
    const plan = clinic.planId
      ? await withPlatform((ptx) =>
          ptx.plan.findUnique({
            where: { id: clinic.planId! },
            select: { id: true, name: true, description: true, priceMonthly: true, currency: true, billingPeriod: true, limits: true },
          }),
        )
      : null;
    return {
      plan,
      clinicCurrency: clinic.currency,
      clinicStatus: clinic.status,
      invoices: invoices.map(toInvoice),
    };
  },
);
