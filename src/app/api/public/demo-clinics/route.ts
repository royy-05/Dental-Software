import { FEATURES } from "@/lib/features";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { notFound } from "@/server/errors";

export const GET = handler(
  { summary: "Active clinics list for internal /embed-demo (non-production only)", access: { kind: "public", rateLimit: "publicReadPerIp" } },
  async () => {
    if (!FEATURES.embedDemo) throw notFound("Endpoint");
    const rows = await withPlatform((tx) =>
      tx.clinic.findMany({
        where: { deletedAt: null, status: { in: ["active", "trial"] }, widgetEnabled: true },
        select: { slug: true, name: true },
        orderBy: { name: "asc" },
        take: 25,
      }),
    );
    return { clinics: rows };
  },
);
