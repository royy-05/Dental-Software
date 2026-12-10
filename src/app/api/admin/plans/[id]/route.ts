import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { notFound } from "@/server/errors";
import { json, toPlan } from "@/server/mappers";
import { zFeatureKey, zId, zName } from "@/lib/schemas";

const patchSchema = z
  .object({
    name: zName(60),
    priceMonthly: z.number().int().min(0).max(100_000),
    currency: z.string().trim().min(3).max(10),
    billingPeriod: z.enum(["monthly", "quarterly", "annual"]),
    description: z.string().max(400),
    active: z.boolean(),
    limits: z
      .object({
        locations: z.number().int().min(1).max(1000),
        providers: z.number().int().min(1).max(10_000),
        users: z.number().int().min(1).max(10_000),
        bookingsPerMonth: z.number().int().min(0).max(10_000_000),
        modules: z.array(zFeatureKey),
      })
      .partial(),
  })
  .partial();

export const PATCH = handler(
  { summary: "Edit a plan (requires re-authentication)", access: { kind: "platform", permission: "billing:write" }, requireReauth: true, params: z.object({ id: zId }), body: patchSchema },
  async ({ params, body, actor }) =>
    withPlatform(async (tx) => {
      const p = await tx.plan.findUnique({ where: { id: params.id } });
      if (!p) throw notFound("Plan");
      const limits = body.limits ? json({ ...(p.limits as object), ...body.limits }) : undefined;
      const row = await tx.plan.update({
        where: { id: p.id },
        data: {
          name: body.name,
          priceMonthly: body.priceMonthly,
          currency: body.currency ? body.currency.toUpperCase() : undefined,
          billingPeriod: body.billingPeriod,
          description: body.description,
          active: body.active,
          limits,
        },
      });
      await audit(tx, actor, {
        action: body.limits?.modules ? "Updated plan modules" : "Updated plan",
        category: "billing",
        target: row.name,
        before: { name: p.name, priceMonthly: p.priceMonthly, currency: p.currency, active: p.active },
        after: { name: row.name, priceMonthly: row.priceMonthly, currency: row.currency, active: row.active },
      });
      return toPlan(row);
    }),
);
