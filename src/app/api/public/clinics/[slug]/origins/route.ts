import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { slugParams } from "@/server/public-params";
import { resolvePublicSlug } from "@/server/services/public";

export const GET = handler(
  { summary: "Public widget allowed frame-ancestor origins for CSP", access: { kind: "public", rateLimit: "publicReadPerIp" }, params: slugParams },
  async ({ params }) => {
    const res = await resolvePublicSlug(params.slug);
    if (res.kind !== "ok") return { allowedOrigins: [] };
    const row = await withPlatform((tx) =>
      tx.clinic.findUnique({ where: { id: res.clinicId }, select: { allowedOrigins: true } }),
    );
    return { allowedOrigins: row?.allowedOrigins ?? [] };
  },
);
