import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { json } from "@/server/mappers";
import { platformSettings } from "@/server/services/notify";
import { zEmail, zName, zText } from "@/lib/schemas";

const patchSchema = z.object({
  platformName: zName(80).optional(),
  supportEmail: zEmail.optional(),
  defaultTimeZone: z.string().trim().min(3).max(60).optional(),
  sessionIdleMinutes: z.number().int().min(5).max(120).optional(),
  dataRetentionDays: z.number().int().min(30).max(3650).optional(),
  maintenanceMode: z.boolean().optional(),
  poweredByText: zText(120).optional(),
});

export const GET = handler(
  { summary: "Read platform configuration", access: { kind: "platform", permission: "system:read" } },
  async () => withPlatform(platformSettings),
);

export const PATCH = handler(
  {
    summary: "Update platform settings (requires re-authentication)",
    access: { kind: "platform", permission: "system:write" },
    requireReauth: true,
    body: patchSchema,
  },
  async ({ body, actor }) =>
    withPlatform(async (tx) => {
      const current = (await platformSettings(tx)) as unknown as Record<string, unknown>;
      const branding = { ...((current?.branding as Record<string, unknown>) ?? {}) };
      if (body.platformName !== undefined) branding.platformName = body.platformName;
      if (body.poweredByText !== undefined) branding.poweredByText = body.poweredByText;

      const next: Record<string, unknown> = {
        ...current,
        branding,
        ...(body.supportEmail !== undefined ? { supportEmail: body.supportEmail } : {}),
        ...(body.defaultTimeZone !== undefined ? { defaultTimeZone: body.defaultTimeZone } : {}),
        ...(body.sessionIdleMinutes !== undefined ? { sessionIdleMinutes: body.sessionIdleMinutes } : {}),
        ...(body.dataRetentionDays !== undefined ? { dataRetentionDays: body.dataRetentionDays } : {}),
        ...(body.maintenanceMode !== undefined ? { maintenanceMode: body.maintenanceMode } : {}),
      };

      await tx.platformSetting.upsert({
        where: { id: "platform" },
        create: { id: "platform", value: json(next) },
        update: { value: json(next) },
      });

      await audit(tx, actor, {
        action: "Updated platform settings",
        category: "settings",
        target: "Platform",
        before: current,
        after: next,
      });

      return next;
    }),
);
