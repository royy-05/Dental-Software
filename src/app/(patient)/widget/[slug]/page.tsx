import { notFound, redirect } from "next/navigation";
import { FEATURES } from "@/lib/features";
import { publicBundleForSlug } from "@/server/services/public";
import { WidgetClient } from "./client";

export const dynamic = "force-dynamic";

export default async function WidgetSlugPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!FEATURES.widget) notFound();

  const { slug } = await params;
  const sp = await searchParams;
  const res = await publicBundleForSlug(slug, "widget").catch(() => null);
  if (!res) notFound();
  if ("kind" in res) {
    if (res.kind === "redirect") redirect(`/widget/${res.currentSlug}`);
    notFound();
  }

  const pickStr = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

  return (
    <WidgetClient
      bundle={res}
      locale="en"
      preselect={{
        locationId: pickStr(sp.location),
        reasonId: pickStr(sp.reason),
        providerId: pickStr(sp.provider),
      }}
      tracking={{
        referrerDomain: pickStr(sp.ref),
        utm: {
          source: pickStr(sp.utm_source),
          medium: pickStr(sp.utm_medium),
          campaign: pickStr(sp.utm_campaign),
        },
      }}
    />
  );
}
