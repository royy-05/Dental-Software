import { z } from "zod";
import { handler } from "@/server/http";
import { publicBundleForSlug } from "@/server/services/public";
import { slugParams } from "@/server/public-params";

const query = z.object({
  channel: z.enum(["booking_page", "widget"]).optional().default("booking_page"),
});

export const GET = handler(
  { summary: "Public booking profile & active catalog for a clinic slug", access: { kind: "public", rateLimit: "publicReadPerIp" }, params: slugParams, query },
  async ({ params, query }) => {
    const res = await publicBundleForSlug(params.slug, query.channel);
    if ("kind" in res && res.kind === "redirect") {
      return { redirectToSlug: res.currentSlug };
    }
    const { clinicId: _id, ...bundle } = res;
    return bundle;
  },
);
