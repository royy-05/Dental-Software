import Link from "next/link";
import { CalendarClock, ArrowLeft, ShieldCheck } from "lucide-react";

export const metadata = {
  title: "Clinic Login Opens Soon",
};

export default function ClinicLoginPage() {
  return (
    <main id="main" className="min-h-screen bg-[#F7F6F2] px-4 py-16 text-[#1A2B2A]">
      <div className="mx-auto max-w-lg rounded-2xl border border-[#DCE1DC] bg-white p-8 shadow-sm sm:p-10">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0B2E2B] text-white">
            <CalendarClock className="h-5 w-5" aria-hidden />
          </div>
          <span className="text-lg font-bold tracking-tight text-[#0B2E2B]">Kivi Health</span>
        </div>

        <h1 className="mt-7 text-2xl font-bold tracking-tight text-[#0B2E2B]">Clinic login opens soon</h1>
        <p className="mt-3 text-base leading-relaxed text-[#425553]">
          The clinic dashboard for practice owners, managers and front desk teams is scheduled for our next release phase. Your practice data isolation, booking rules and admin controls are already active on the platform.
        </p>

        <div className="mt-6 rounded-xl border border-[#DCE1DC] bg-[#F7F6F2] p-4 text-sm text-[#273B39]">
          <p className="flex items-center gap-2 font-semibold text-[#0B2E2B]">
            <ShieldCheck className="h-4 w-4 text-[#0D4F4B]" aria-hidden />
            Are you on the platform operations team?
          </p>
          <p className="mt-1 text-[#425553]">
            Platform administrators and support agents can sign in directly through the Admin Portal.
          </p>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-lg border border-[#CBD3CD] bg-white px-4 py-2.5 text-sm font-semibold text-[#0B2E2B] transition hover:bg-[#F7F6F2]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Back to home
          </Link>
          <Link
            href="/admin/login"
            className="inline-flex items-center justify-center rounded-lg bg-[#0D4F4B] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0B2E2B]"
          >
            Go to Admin login
          </Link>
        </div>
      </div>
    </main>
  );
}
