import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { conflict } from "@/server/errors";
import { json, toPlan } from "@/server/mappers";
import { zFeatureKey, zName } from "@/lib/schemas";

const createPlanSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{2,40}$/).optional(),
  name: zName(60),
  priceMonthly: z.number().int().min(0).max(100_000).default(0),
  currency: z.string().trim().min(3).max(10).default("USD"),
  billingPeriod: z.enum(["monthly", "quarterly", "annual"]).default("monthly"),
  description: z.string().max(400).default(""),
  active: z.boolean().default(true),
  limits: z.object({
    locations: z.number().int().min(1).max(1000).default(1),
    providers: z.number().int().min(1).max(10_000).default(5),
    users: z.number().int().min(1).max(10_000).default(5),
    bookingsPerMonth: z.number().int().min(0).max(10_000_000).default(500),
    modules: z.array(zFeatureKey).default([]),
  }),
});

export const GET = handler(
  { summary: "Subscription plans (Starter, Growth, Scale, and custom plans)", access: { kind: "platform", permission: "clinics:read" } },
  async () => withPlatform(async (tx) => (await tx.plan.findMany({ orderBy: { priceMonthly: "asc" } })).map(toPlan)),
);

export const POST = handler(
  { summary: "Create a plan (requires re-authentication)", access: { kind: "platform", permission: "billing:write" }, requireReauth: true, body: createPlanSchema },
  async ({ body, actor }) =>
    withPlatform(async (tx) => {
      const id = body.id ?? body.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      if (await tx.plan.findUnique({ where: { id } })) throw conflict("A plan with this identifier already exists.");
      const row = await tx.plan.create({
        data: {
          id,
          name: body.name,
          priceMonthly: body.priceMonthly,
          currency: body.currency.toUpperCase(),
          billingPeriod: body.billingPeriod,
          description: body.description,
          active: body.active,
          limits: json(body.limits),
        },
      });
      await audit(tx, actor, { action: "Created plan", category: "billing", target: row.name, after: { id, priceMonthly: row.priceMonthly, currency: row.currency } });
      return toPlan(row);
    }),
);
