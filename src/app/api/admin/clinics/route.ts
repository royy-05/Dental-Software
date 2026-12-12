import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { toClinic } from "@/server/mappers";
import { registerClinic, registerClinicSchema } from "@/server/services/admin";
import { dispatchEmailJobs } from "@/server/messaging/templates";

const querySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.string().max(30).optional(),
  planId: z.string().max(64).optional(),
  groupId: z.string().max(64).optional(),
  includeDeleted: z.enum(["true", "false"]).optional().default("true"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const GET = handler(
  { summary: "Searchable, filterable, paginated list of clinics", access: { kind: "platform", permission: "clinics:read" }, query: querySchema },
  async ({ query }) =>
    withPlatform(async (tx) => {
      const where: Record<string, unknown> = {};
      if (query.includeDeleted === "false") where.deletedAt = null;
      if (query.status && query.status !== "all") where.status = query.status;
      if (query.planId && query.planId !== "all") where.planId = query.planId;
      if (query.groupId && query.groupId !== "all") where.groupId = query.groupId;
      if (query.q) {
        where.OR = [
          { name: { contains: query.q, mode: "insensitive" } },
          { slug: { contains: query.q, mode: "insensitive" } },
          { email: { contains: query.q, mode: "insensitive" } },
          { country: { contains: query.q, mode: "insensitive" } },
        ];
      }

      const [total, rows] = await Promise.all([
        tx.clinic.count({ where }),
        tx.clinic.findMany({
          where,
          include: {
            holidays: true,
            blockouts: true,
            featureFlags: true,
            plan: true,
            group: { select: { id: true, name: true } },
            invites: {
              where: { kind: "clinic_owner", acceptedAt: null, revokedAt: null },
              orderBy: { createdAt: "desc" },
              take: 1,
            },
          },
          orderBy: { createdAt: "desc" },
          skip: (query.page - 1) * query.limit,
          take: query.limit,
        }),
      ]);

      const ownerIds = rows.map((r) => r.ownerUserId).filter((x): x is string => !!x);
      const owners = ownerIds.length
        ? await tx.user.findMany({ where: { id: { in: ownerIds } }, select: { id: true, name: true, email: true } })
        : [];

      return {
        total,
        page: query.page,
        limit: query.limit,
        items: rows.map((r) => ({
          ...toClinic(r),
          planName: r.plan.name,
          groupName: r.group?.name ?? null,
          owner: owners.find((o) => o.id === r.ownerUserId) ?? null,
          pendingInvite: r.invites[0]
            ? {
                id: r.invites[0].id,
                email: r.invites[0].email,
                name: r.invites[0].name,
                expiresAt: r.invites[0].expiresAt.toISOString(),
                expired: r.invites[0].expiresAt.getTime() < Date.now(),
              }
            : null,
        })),
      };
    }),
);

export const POST = handler(
  {
    summary: "Register a clinic and queue the owner invitation email",
    access: { kind: "platform", permission: "clinics:write" },
    body: registerClinicSchema,
  },
  async ({ body, actor }) => {
    const { clinic, emailLogId } = await withPlatform(async (tx) => {
      const res = await registerClinic(tx, body, actor);
      const row = await tx.clinic.findUniqueOrThrow({
        where: { id: res.clinicId },
        include: { holidays: true, blockouts: true, featureFlags: true },
      });
      return { clinic: toClinic(row), emailLogId: res.emailLogId };
    });
    await dispatchEmailJobs([emailLogId]);
    return clinic;
  },
);
