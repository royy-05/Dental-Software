import { LandingPage } from "@/components/marketing/landing-page";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const contactEmail = process.env.PUBLIC_CONTACT_EMAIL ?? "hello@kivihealth.example.com";
  const baseUrl = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Kivi Health Booking Platform",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: baseUrl,
    description:
      "Multi-clinic online appointment booking software for dental, physiotherapy, dermatology and multi-location practices.",
    provider: {
      "@type": "Organization",
      name: "Kivi Health",
      email: contactEmail,
      url: baseUrl,
    },
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <LandingPage contactEmail={contactEmail} />
    </>
  );
}
