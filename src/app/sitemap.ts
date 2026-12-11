import type { MetadataRoute } from "next";
import { withPlatform } from "@/server/db";
import { FEATURES } from "@/lib/features";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const now = new Date();

  const items: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${baseUrl}/privacy`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
    { url: `${baseUrl}/terms`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
  ];

  if (FEATURES.bookingPage) {
    const clinics = await withPlatform((tx) =>
      tx.clinic.findMany({
        where: {
          deletedAt: null,
          status: { in: ["active", "trial"] },
          bookingPageEnabled: true,
          widgetEnabled: true,
          locations: { some: { active: true } },
          providers: { some: { active: true, showOnline: true, hours: { some: { enabled: true } } } },
          reasons: { some: { active: true, visibility: "online" } },
        },
        select: { slug: true },
        take: 1000,
      }),
    ).catch(() => []);

    for (const c of clinics) {
      items.push({
        url: `${baseUrl}/book/${c.slug}`,
        lastModified: now,
        changeFrequency: "daily",
        priority: 0.8,
      });
    }
  }

  return items;
}
