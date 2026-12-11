import { z } from "zod";
import { handler, zId } from "@/server/http";
import { prisma, withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { badRequest, forbidden, notFound } from "@/server/errors";
import { FEATURES } from "@/lib/features";

const IMPERSONATION_TTL_MINUTES = 30;

export const GET = handler(
  { summary: "Inspect current impersonation state and clinics eligible for impersonation", access: { kind: "platform", permission: "impersonate:use" } },
  async ({ auth }) =>
    withPlatform(async (tx) => {
      const clinics = await tx.clinic.findMany({
        where: { deletedAt: null },
        select: { id: true, name: true, slug: true, status: true, country: true, timeZone: true },
        orderBy: { name: "asc" },
      });
      const activeClinic = auth.impersonation ? clinics.find((c) => c.id === auth.impersonation!.clinicId) ?? null : null;
      return {
        clinicPanelEnabled: FEATURES.clinicPanel,
        ttlMinutes: IMPERSONATION_TTL_MINUTES,
        active: auth.impersonation
          ? {
              clinicId: auth.impersonation.clinicId,
              clinicSlug: activeClinic?.slug ?? auth.impersonation.clinicSlug,
              clinicName: activeClinic?.name ?? auth.impersonation.clinicId,
              reason: auth.impersonation.reason,
              startedAt: new Date(auth.impersonation.startedAt).toISOString(),
              expiresAt: new Date(new Date(auth.impersonation.startedAt).getTime() + IMPERSONATION_TTL_MINUTES * 60_000).toISOString(),
            }
          : null,
        clinics,
      };
    }),
);

export const POST = handler(
  {
    summary: "Start audited clinic impersonation session (30 min cap, mandatory reason)",
    access: { kind: "platform", permission: "impersonate:use" },
    body: z.object({ clinicId: zId, reason: z.string().trim().min(5, "Give a reason of at least 5 characters").max(500) }),
  },
  async ({ auth, body, actor }) => {
    if (!FEATURES.clinicPanel) {
      throw badRequest("Impersonation is available when the clinic panel launches.");
    }
    const clinicSlug = await withPlatform(async (tx) => {
      const clinic = await tx.clinic.findUnique({ where: { id: body.clinicId } });
      if (!clinic || clinic.deletedAt) throw notFound("Clinic");
      if (clinic.status === "suspended" && auth.platformRole !== "super_admin") {
        throw forbidden("Only a Super Admin can impersonate a suspended clinic.");
      }
      if (auth.impersonation) throw badRequest("End the current impersonation first.");

      const startedAt = new Date();
      await tx.authSession.update({
        where: { id: auth.sessionId },
        data: { impersonationClinic: clinic.id, impersonationReason: body.reason, impersonationAt: startedAt },
      });
      await audit(tx, actor, {
        action: "Started clinic impersonation",
        category: "impersonation",
        target: clinic.name,
        clinicId: clinic.id,
        details: `Reason: ${body.reason}`,
        after: { clinicId: clinic.id, reason: body.reason, expiresAt: new Date(startedAt.getTime() + IMPERSONATION_TTL_MINUTES * 60_000).toISOString() },
      });
      return clinic.slug;
    });
    return { ok: true, clinicId: body.clinicId, clinicSlug };
  },
);

export const DELETE = handler(
  { summary: "End active clinic impersonation (audited)", access: { kind: "platform", permission: "impersonate:use" } },
  async ({ auth, actor }) => {
    if (!auth.impersonation) return { ok: true };
    const imp = auth.impersonation;
    await withPlatform(async (tx) => {
      const clinic = await tx.clinic.findUnique({ where: { id: imp.clinicId }, select: { name: true } });
      await audit(tx, actor, {
        action: "Ended clinic impersonation",
        category: "impersonation",
        target: clinic?.name ?? imp.clinicId,
        clinicId: imp.clinicId,
      });
    });
    await prisma.authSession.update({
      where: { id: auth.sessionId },
      data: { impersonationClinic: null, impersonationReason: null, impersonationAt: null },
    });
    return { ok: true };
  },
);
