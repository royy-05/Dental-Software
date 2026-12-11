import { handler } from "@/server/http";
import { withPlatform, withTenant } from "@/server/db";
import { effectiveTemplates } from "@/server/services/notify";
import { PHASE_C_TEMPLATE_DEFAULTS } from "@/lib/notify";

const CORE_EVENTS = Object.keys(PHASE_C_TEMPLATE_DEFAULTS) as (keyof typeof PHASE_C_TEMPLATE_DEFAULTS)[];
const CORE_EVENT_SET = new Set<string>(CORE_EVENTS);

export const GET = handler(
  { summary: "All 9 patient & clinic email templates (clinic overrides or platform defaults)", access: { kind: "clinic", permission: "templates:manage" } },
  async ({ clinicId }) => {
    const existing = await withTenant(clinicId, (tx) => effectiveTemplates(tx, clinicId));
    const missing = CORE_EVENTS.filter((event) => !existing.some((e) => e.event === event));
    if (missing.length > 0) {
      await withPlatform(async (ptx) => {
        for (const event of missing) {
          const found = await ptx.messageTemplate.findFirst({ where: { clinicId: null, event, channel: "email" } });
          if (!found) {
            const def = PHASE_C_TEMPLATE_DEFAULTS[event];
            await ptx.messageTemplate.create({
              data: { clinicId: null, event, channel: "email", subject: def.subject, body: def.body, enabled: true },
            });
          }
        }
      });
      const reloaded = await withTenant(clinicId, (tx) => effectiveTemplates(tx, clinicId));
      return reloaded
        .filter((t) => CORE_EVENT_SET.has(t.event))
        .sort((a, b) => CORE_EVENTS.indexOf(a.event as keyof typeof PHASE_C_TEMPLATE_DEFAULTS) - CORE_EVENTS.indexOf(b.event as keyof typeof PHASE_C_TEMPLATE_DEFAULTS));
    }
    return existing
      .filter((t) => CORE_EVENT_SET.has(t.event))
      .sort((a, b) => CORE_EVENTS.indexOf(a.event as keyof typeof PHASE_C_TEMPLATE_DEFAULTS) - CORE_EVENTS.indexOf(b.event as keyof typeof PHASE_C_TEMPLATE_DEFAULTS));
  },
);
