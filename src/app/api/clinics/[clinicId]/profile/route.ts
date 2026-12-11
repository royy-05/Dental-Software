import { z } from "zod";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { json } from "@/server/mappers";
import { loadClinicBundle } from "@/server/services/clinic";
import { zBranding, zClinicSettings, zEmail, zName, zText } from "@/lib/schemas";

const body = z
  .object({
    name: zName(),
    phone: zText(40),
    email: zEmail.or(z.literal("")),
    address: zText(300),
    description: zText(2000),
    website: zText(500),
    logoUrl: zText(2048),
    timeZone: z.string().trim().min(3).max(60),
    currency: z.enum(["AED", "INR", "USD"]),
    defaultLanguage: z.string().trim().min(2).max(10),
    branding: zBranding,
    settings: zClinicSettings,
    rwg: z.object({ enabled: z.boolean(), websiteUrl: zText(2048) }),
    retentionDays: z.number().int().min(30).max(3650).nullable(),
  })
  .partial();

const LABELS: Record<string, string> = {
  name: "practice name",
  phone: "phone",
  email: "email",
  address: "address",
  description: "description",
  website: "website",
  logoUrl: "logo",
  timeZone: "time zone",
  currency: "currency",
  defaultLanguage: "language",
  branding: "appearance",
  settings: "settings",
  rwg: "integrations",
  retentionDays: "data retention",
};

export const PATCH = handler(
  { summary: "Update clinic profile and settings", access: { kind: "clinic", permission: "settings:manage" }, body },
  async ({ clinicId, body, actor }) =>
    withTenant(clinicId, async (tx) => {
      const current = await tx.clinic.findUniqueOrThrow({ where: { id: clinicId } });
      const data: Record<string, unknown> = {};
      const changed: string[] = [];
      for (const [k, v] of Object.entries(body)) {
        if (v === undefined) continue;
        changed.push(LABELS[k] ?? k);
        if (k === "settings") {
          const s = v as z.infer<typeof zClinicSettings>;
          data.settings = json(s);
        } else if (k === "rwg") {
          data.rwg = json({ ...(current.rwg as object), ...(v as object) });
        } else if (k === "branding") {
          data.branding = json(v);
        } else if (k === "logoUrl") {
          data.logoUrl = v ? String(v) : null;
        } else {
          data[k] = v;
        }
      }
      await tx.clinic.update({ where: { id: clinicId }, data });
      if (changed.length) {
        await audit(tx, actor, {
          action: `Updated ${[...new Set(changed)].join(", ")}`,
          category: "settings",
          target: current.name,
          clinicId,
          before: { name: current.name, timeZone: current.timeZone, currency: current.currency },
          after: { name: data.name ?? current.name, timeZone: data.timeZone ?? current.timeZone, currency: data.currency ?? current.currency },
        });
      }
      return loadClinicBundle(tx, clinicId);
    }),
);
