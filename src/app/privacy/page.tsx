import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata = {
  title: "Privacy Policy (Draft)",
  description: "Draft privacy policy notice for Kivi Health Booking Platform.",
};

export default function PrivacyPage() {
  const contactEmail = process.env.PUBLIC_CONTACT_EMAIL ?? "hello@kivihealth.example.com";
  return (
    <main id="main" className="min-h-screen bg-[#F7F6F2] px-4 py-14 text-[#1A2B2A]">
      <article className="mx-auto max-w-3xl rounded-2xl border border-[#DCE1DC] bg-white p-8 shadow-sm sm:p-12">
        <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-[#0D4F4B] hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to Kivi Health
        </Link>

        <div className="mt-6 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <strong>Draft document notice:</strong> This is a placeholder draft prepared for pre-launch review. Replace this copy with legal counsel-approved policy language prior to commercial onboarding.
        </div>

        <h1 className="mt-8 text-3xl font-bold tracking-tight text-[#0B2E2B]">Privacy Policy</h1>
        <p className="mt-2 text-sm text-[#4D605E]">Status: Draft placeholder for platform owner review</p>

        <div className="mt-8 space-y-6 text-base leading-relaxed text-[#273B39]">
          <section>
            <h2 className="text-lg font-semibold text-[#0B2E2B]">1. Scope and data controller</h2>
            <p className="mt-2">
              Kivi Health provides appointment scheduling software for healthcare clinics across Dubai and India. Each clinic manages its own patient appointments within an isolated tenant workspace enforced at the database layer.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-[#0B2E2B]">2. Information processed</h2>
            <p className="mt-2">
              When clinics and platform operators use Kivi Health, the platform processes staff account details, scheduling configuration, email delivery logs and audit records needed for clinic operations and account security.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-[#0B2E2B]">3. Security controls</h2>
            <p className="mt-2">
              Platform operator sessions enforce two-factor authentication, Argon2id password hashing, signed HttpOnly cookies, idle session expiry and an append-only audit trail.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-[#0B2E2B]">4. Contact</h2>
            <p className="mt-2">
              Questions regarding privacy or legal policy customization can be sent to{" "}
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
