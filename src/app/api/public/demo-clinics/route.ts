import { FEATURES } from "@/lib/features";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { notFound } from "@/server/errors";

export const GET = handler(
  { summary: "Live active clinics list for internal /embed-demo (non-production only)", access: { kind: "public", rateLimit: "publicReadPerIp" } },
  async () => {
    if (process.env.NODE_ENV === "production" || !FEATURES.embedDemo) {
      throw notFound("Endpoint");
    }

    const rows = await withPlatform((tx) =>
      tx.clinic.findMany({
        where: {
          deletedAt: null,
          status: { in: ["active", "trial"] },
          widgetEnabled: true,
          locations: { some: { active: true } },
        },
        select: {
          slug: true,
          name: true,
          providers: {
            where: { active: true, showOnline: true },
            select: {
              id: true,
              weeklyHours: true,
              hours: { where: { enabled: true }, select: { id: true } },
            },
          },
          reasons: {
            where: { active: true, visibility: "online" },
            select: {
              id: true,
              providers: { select: { providerId: true } },
            },
          },
        },
        orderBy: { name: "asc" },
        take: 50,
      }),
    );

    const liveClinics = rows
      .filter((c) => {
        const validProviderIds = new Set(
          c.providers
            .filter((p) => {
              if (p.hours.length > 0) return true;
              const wh = (p.weeklyHours as Record<string, { enabled?: boolean }> | null) ?? {};
              return Object.values(wh).some((d) => !!d?.enabled);
            })
            .map((p) => p.id),
        );
        return validProviderIds.size > 0 && c.reasons.some((r) => r.providers.some((rp) => validProviderIds.has(rp.providerId)));
      })
      .map((c) => ({ slug: c.slug, name: c.name }));

    return { clinics: liveClinics };
  },
);
