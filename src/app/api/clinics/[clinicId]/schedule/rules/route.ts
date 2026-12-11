import { z } from "zod";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { json } from "@/server/mappers";
import { defaultFlow } from "@/lib/clinic-defaults";
import type { FlowConfig } from "@/types";

const rulesSchema = z.object({
  slotInterval: z.number().int().min(5).max(240),
  bufferMinutes: z.number().int().min(0).max(240),
});

export const PUT = handler(
  { summary: "Update clinic slot interval and buffer between appointments", access: { kind: "clinic", permission: "schedule:manage" }, body: rulesSchema },
  async ({ clinicId, body, actor }) =>
    withTenant(clinicId, async (tx) => {
      const clinic = await tx.clinic.findUniqueOrThrow({ where: { id: clinicId } });
      const flow = await tx.clinicFlow.findUnique({ where: { clinicId } });
      const base = (flow?.draft as unknown as FlowConfig | undefined) ?? defaultFlow((clinic.specialty as "dental" | "physio" | "dermatology") ?? "dental");
      const next: FlowConfig = {
        ...base,
        rules: { ...base.rules, slotInterval: body.slotInterval, bufferMinutes: body.bufferMinutes },
      };
      const ver = flow?.publishedVersion ?? 1;
      await tx.clinicFlow.upsert({
        where: { clinicId },
        create: { clinicId, draft: json(next), publishedVersion: ver, draftUpdatedAt: new Date() },
        update: { draft: json(next), draftUpdatedAt: new Date() },
      });
      await tx.flowVersion.upsert({
        where: { clinicId_version: { clinicId, version: ver } },
        create: { clinicId, version: ver, publishedBy: actor.name, note: "Schedule defaults update", config: json(next) },
        update: { config: json(next) },
      });
      await audit(tx, actor, {
        action: "Updated slot interval and buffer",
        category: "settings",
        target: "Schedule",
        clinicId,
        after: body,
      });
      return next.rules;
    }),
);
