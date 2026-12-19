import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { toUser } from "@/server/mappers";
import { clinicRole } from "@/server/auth/context";
import { PERMISSIONS, PLATFORM_ALL } from "@/lib/permissions";

export const GET = handler(
  { summary: "Current user, clinic access and effective permissions", access: { kind: "user", allowDuringTwoFactorSetup: true } },
  async ({ auth }) => {
    const { user, clinics } = await withPlatform(async (tx) => {
      const user = await tx.user.findUniqueOrThrow({ where: { id: auth.userId }, include: { memberships: true } });
      const clinics = await tx.clinic.findMany({
        where: {
          deletedAt: null,
          status: { not: "suspended" },
          ...(auth.platformRole ? {} : { id: { in: auth.memberships.map((m) => m.clinicId) } }),
        },
        select: {
          id: true,
          name: true,
          slug: true,
          specialty: true,
          status: true,
          country: true,
          currency: true,
          timeZone: true,
          logoUrl: true,
          isDemo: true,
        },
        orderBy: { name: "asc" },
      });
      return { user, clinics };
    });
    const accessible = clinics.filter((c) => clinicRole(auth, c.id));
    const platformSet = new Set<string>(PLATFORM_ALL);
    return {
      user: toUser(user),
      platformRole: auth.platformRole,
      impersonation: auth.impersonation,
      needsTwoFactorSetup: auth.needsTwoFactorSetup,
      lastReauthAt: new Date(auth.lastReauthAt).toISOString(),
      clinics: accessible.map((c) => ({ ...c, role: clinicRole(auth, c.id), permissions: PERMISSIONS[clinicRole(auth, c.id)!] })),
      platformPermissions: auth.platformRole ? PERMISSIONS[auth.platformRole].filter((p) => platformSet.has(p)) : [],
    };
  },
);
