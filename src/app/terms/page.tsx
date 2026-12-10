import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata = {
  title: "Terms of Service (Draft)",
  description: "Draft terms of service notice for Kivi Health Booking Platform.",
};

export default function TermsPage() {
  const contactEmail = process.env.PUBLIC_CONTACT_EMAIL ?? "hello@kivihealth.example.com";
  return (
    <main id="main" className="min-h-screen bg-[#F7F6F2] px-4 py-14 text-[#1A2B2A]">
      <article className="mx-auto max-w-3xl rounded-2xl border border-[#DCE1DC] bg-white p-8 shadow-sm sm:p-12">
        <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-[#0D4F4B] hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to Kivi Health
        </Link>

        <div className="mt-6 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <strong>Draft document notice:</strong> This is a placeholder draft prepared for pre-launch review. Replace this text with final commercial terms approved by your legal team before onboarding clinics.
        </div>

        <h1 className="mt-8 text-3xl font-bold tracking-tight text-[#0B2E2B]">Terms of Service</h1>
        <p className="mt-2 text-sm text-[#4D605E]">Status: Draft placeholder for platform owner review</p>

        <div className="mt-8 space-y-6 text-base leading-relaxed text-[#273B39]">
          <section>
            <h2 className="text-lg font-semibold text-[#0B2E2B]">1. Platform access</h2>
            <p className="mt-2">
              Access to clinic and platform operator accounts on Kivi Health is provisioned by invitation. Administrators must keep credentials and two-factor recovery codes confidential.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-[#0B2E2B]">2. Authorized clinical use</h2>
            <p className="mt-2">
              Clinics remain responsible for their clinical schedules, patient communications and local regulatory compliance in their operating jurisdiction.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-[#0B2E2B]">3. Service communications</h2>
            <p className="mt-2">
              Kivi Health currently delivers transactional scheduling and security notifications via email. SMS and WhatsApp channels remain planned for future release phases.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-[#0B2E2B]">4. Contact</h2>
            <p className="mt-2">
              To finalize service agreements or request changes, contact{" "}
              <a className="font-semibold text-[#0D4F4B] underline" href={`mailto:${contactEmail}`}>
                {contactEmail}
              </a>
              .
            </p>
          </section>
        </div>
      </article>
    </main>
  );
}
