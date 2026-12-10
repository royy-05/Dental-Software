import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { notFound } from "@/server/errors";
import { PLATFORM_FLAG_CATALOG } from "@/lib/features";
import { zId } from "@/lib/schemas";

export const GET = handler(
  { summary: "List platform-wide feature flags, defaults, clinic overrides and recent audit attribution", access: { kind: "platform", permission: "clinics:read" } },
  async () =>
    withPlatform(async (tx) => {
      const [platformRows, overrides, clinics] = await Promise.all([
        tx.platformFlag.findMany({ orderBy: { key: "asc" } }),
        tx.featureFlag.findMany({ orderBy: { key: "asc" } }),
        tx.clinic.findMany({ where: { deletedAt: null }, select: { id: true, name: true, slug: true }, orderBy: { name: "asc" } }),
      ]);

      const platformByKey = new Map(platformRows.map((r) => [r.key, r]));
      const clinicById = new Map(clinics.map((c) => [c.id, c]));

      const flags = PLATFORM_FLAG_CATALOG.map((def) => {
        const stored = platformByKey.get(def.key);
        const flagOverrides = overrides
          .filter((o) => o.key === def.key)
          .map((o) => ({
            clinicId: o.clinicId,
            clinicName: clinicById.get(o.clinicId)?.name ?? o.clinicId,
            clinicSlug: clinicById.get(o.clinicId)?.slug ?? "",
            enabled: o.enabled,
            updatedAt: o.updatedAt.toISOString(),
            updatedByName: o.updatedByName ?? "Admin",
          }));

        return {
          key: def.key,
          label: def.label,
          description: def.description,
          stage: def.stage,
          defaultEnabled: def.defaultEnabled,
          enabled: stored?.enabled ?? def.defaultEnabled,
          updatedAt: stored?.updatedAt.toISOString(),
          updatedByName: stored?.updatedByName ?? "System",
          overrides: flagOverrides,
        };
      });

      return { flags, clinics };
    }),
);

const patchSchema = z.discriminatedUnion("scope", [
  z.object({
    scope: z.literal("platform"),
    key: z.string().min(1).max(64),
    enabled: z.boolean(),
  }),
  z.object({
    scope: z.literal("clinic"),
    clinicId: zId,
    key: z.string().min(1).max(64),
    enabled: z.boolean().nullable(),
  }),
]);

export const PATCH = handler(
  { summary: "Toggle platform feature default or per-clinic override", access: { kind: "platform", permission: "flags:write" }, body: patchSchema },
  async ({ body, actor }) =>
    withPlatform(async (tx) => {
      const def = PLATFORM_FLAG_CATALOG.find((f) => f.key === body.key);
      if (!def) throw notFound("Feature flag");

      if (body.scope === "platform") {
        const current = await tx.platformFlag.findUnique({ where: { key: body.key } });
        const row = await tx.platformFlag.upsert({
          where: { key: body.key },
          create: { key: body.key, enabled: body.enabled, updatedById: actor.id, updatedByName: actor.name },
          update: { enabled: body.enabled, updatedById: actor.id, updatedByName: actor.name },
        });
        await audit(tx, actor, {
          action: `${body.enabled ? "Enabled" : "Disabled"} platform flag ${def.label}`,
          category: "settings",
          target: body.key,
          before: { enabled: current?.enabled ?? def.defaultEnabled },
          after: { enabled: row.enabled },
        });
        return { scope: "platform", key: row.key, enabled: row.enabled, updatedByName: row.updatedByName, updatedAt: row.updatedAt.toISOString() };
      }

      const clinic = await tx.clinic.findUnique({ where: { id: body.clinicId } });
      if (!clinic) throw notFound("Clinic");

      const current = await tx.featureFlag.findUnique({ where: { clinicId_key: { clinicId: clinic.id, key: body.key } } });
      if (body.enabled === null) {
        await tx.featureFlag.deleteMany({ where: { clinicId: clinic.id, key: body.key } });
        await audit(tx, actor, {
          action: `Cleared clinic override for ${def.label}`,
          category: "settings",
          target: `${clinic.name} (${body.key})`,
          clinicId: clinic.id,
          before: current ? { enabled: current.enabled } : undefined,
          after: null,
        });
        return { scope: "clinic", clinicId: clinic.id, key: body.key, enabled: null };
      }

      const row = await tx.featureFlag.upsert({
        where: { clinicId_key: { clinicId: clinic.id, key: body.key } },
        create: { clinicId: clinic.id, key: body.key, enabled: body.enabled, updatedById: actor.id, updatedByName: actor.name },
        update: { enabled: body.enabled, updatedById: actor.id, updatedByName: actor.name },
      });
      await audit(tx, actor, {
        action: `${body.enabled ? "Enabled" : "Disabled"} flag ${def.label} for clinic`,
        category: "settings",
        target: `${clinic.name} (${body.key})`,
        clinicId: clinic.id,
        before: current ? { enabled: current.enabled } : { enabled: null },
        after: { enabled: row.enabled },
      });
      return { scope: "clinic", clinicId: clinic.id, key: body.key, enabled: row.enabled, updatedByName: row.updatedByName, updatedAt: row.updatedAt.toISOString() };
    }),
);
