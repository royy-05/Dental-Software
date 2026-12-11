import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { FEATURES } from "@/lib/features";
import { publicBundleForSlug } from "@/server/services/public";
import { PublicBookingPageClient } from "./client";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  if (!FEATURES.bookingPage) return {};
  const { slug } = await params;
  const res = await publicBundleForSlug(slug, "booking_page").catch(() => null);
  if (!res || "kind" in res) return {};

  const baseUrl = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const canonical = `${baseUrl}/book/${res.clinic.slug}`;
  const title = `Book an appointment at ${res.clinic.name}`;
  const description =
    res.clinic.aboutText?.slice(0, 155) ||
    `Book an online ${res.clinic.specialty} appointment with ${res.clinic.name}.`;

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      type: "website",
    },
    ...(res.status !== "live" ? { robots: { index: false, follow: false } } : {}),
  };
}

export default async function PublicBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!FEATURES.bookingPage) notFound();

  const { slug } = await params;
  const sp = await searchParams;
  const res = await publicBundleForSlug(slug, "booking_page").catch(() => null);
  if (!res) notFound();
  if ("kind" in res) {
    if (res.kind === "redirect") redirect(`/book/${res.currentSlug}`);
    notFound();
  }

  const pickStr = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  let referrerDomain = pickStr(sp.ref);
  if (!referrerDomain) {
    const hdrs = await headers();
    const refHeader = hdrs.get("referer");
    if (refHeader) {
      try {
        referrerDomain = new URL(refHeader).hostname;
      } catch {
        // ignore malformed referer
      }
    }
  }
  const baseUrl = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const primaryLoc = res.locations[0];
  const dayCodes = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
  const openingHours = (Object.entries(res.clinic.hours) as [string, { enabled: boolean; start: string; end: string }][])
    .filter(([, h]) => h?.enabled)
    .map(([day, h]) => `${dayCodes[Number(day)] ?? "Mo"} ${h.start}-${h.end}`);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": res.clinic.specialty === "dental" ? "Dentist" : "MedicalClinic",
    name: res.clinic.name,
    url: `${baseUrl}/book/${res.clinic.slug}`,
    ...(res.clinic.phone ? { telephone: res.clinic.phone } : {}),
    ...(res.clinic.email ? { email: res.clinic.email } : {}),
    ...(primaryLoc
      ? {
          address: {
            "@type": "PostalAddress",
            streetAddress: primaryLoc.address,
            addressLocality: primaryLoc.city,
            addressCountry: primaryLoc.country,
          },
        }
      : {}),
    ...(openingHours.length ? { openingHours } : {}),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <PublicBookingPageClient
        bundle={res}
        locale="en"
        tracking={{
          referrerDomain,
          utm: {
            source: pickStr(sp.utm_source),
            medium: pickStr(sp.utm_medium),
            campaign: pickStr(sp.utm_campaign),
          },
        }}
      />
    </>
  );
}
