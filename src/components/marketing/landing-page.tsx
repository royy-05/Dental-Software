"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Lock,
  Mail,
  ShieldCheck,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface LandingPageProps {
  contactEmail: string;
}

const CLINIC_CAPABILITIES = [
  {
    id: "appointments",
    label: "Appointments calendar",
    summary: "Daily calendar, confirmation queue, reschedules and cancellations in your clinic time zone.",
    detailTitle: "Booking queue overview",
    rows: [
      { k: "Confirmation workflow", v: "Unconfirmed to Confirmed status history" },
      { k: "Operatory assignment", v: "Room and chair conflict checking" },
      { k: "Manage link", v: "Patient reschedule & cancel inside clinic window" },
    ],
  },
  {
    id: "providers",
    label: "Doctors & schedules",
    summary: "Clinician working hours, lunch breaks, time off and mapped rooms in one schedule.",
    detailTitle: "Clinician schedule controls",
    rows: [
      { k: "Weekly hours", v: "Per-day clinic open/close windows" },
      { k: "Breaks & blockouts", v: "Clinic-wide holidays or provider blockouts" },
      { k: "Buffers & caps", v: "Min notice hours, buffers & daily cap" },
    ],
  },
  {
    id: "reasons",
    label: "Visit reasons",
    summary: "Service durations, new vs returning patient eligibility and custom pre-visit questions.",
    detailTitle: "Visit reason rules",
    rows: [
      { k: "Duration & buffers", v: "Calculated automatically against slot grid" },
      { k: "Patient eligibility", v: "New patient, existing patient or both" },
      { k: "Conditional fields", v: "Questions appear only when relevant" },
    ],
  },
  {
    id: "roles",
    label: "Team logins & roles",
    summary: "Distinct permissions for Clinic Owner, Clinic Manager and Front Desk staff.",
    detailTitle: "Role separation",
    rows: [
      { k: "Clinic Owner", v: "Full settings, billing, staff removal & exports" },
      { k: "Clinic Manager", v: "Reasons, providers, schedules & reports" },
      { k: "Front Desk", v: "Daily appointments & patient lookup only" },
    ],
  },
  {
    id: "builder",
    label: "Booking form builder",
    summary: "Reorder booking steps, toggle insurance capture, intake fields and draft versioning.",
    detailTitle: "Structured step builder",
    rows: [
      { k: "Step sequence", v: "Reason-first, provider-first or date-first" },
      { k: "Publish history", v: "Draft changes safely with version rollback" },
      { k: "Consent & policy links", v: "Custom privacy and terms acceptance" },
    ],
  },
  {
    id: "insurance",
    label: "Insurance directory",
    summary: "Display in-network, out-of-network or self-pay guidance matched to each practice.",
    detailTitle: "Carrier configuration",
    rows: [
      { k: "Global carrier library", v: "Pick from curated insurers or add custom" },
      { k: "Network warnings", v: "Inform patients clearly before confirmation" },
      { k: "Card details", v: "Optional subscriber & member fields" },
    ],
  },
  {
    id: "analytics",
    label: "Performance & ad tracking",
    summary: "Measure drop-off per step alongside UTM, Google Ads, GBP and referrer attribution.",
    detailTitle: "Attribution without PHI leakage",
    rows: [
      { k: "Source mix", v: "Direct, Website, GBP and Google Ads tracking" },
      { k: "Funnel drop-off", v: "Anonymous step-level completion metrics" },
      { k: "Custom referrers", v: "Dedicated links with ?referrer_id=" },
    ],
  },
];

const EMBED_MODES = {
  inline: {
    label: "Inline",
    description: "Drop the booking scheduler directly inside a dedicated appointments page on your clinic website.",
    snippet: `<div id="kivi-booking"></div>\n<script src="https://app.kivihealth.example/embed.js"\n  data-clinic="your-clinic"\n  data-mode="inline"></script>`,
  },
  popup: {
    label: "Popup modal",
    description: "Launch booking inside an accessible modal dialog when visitors click any existing Book Visit button.",
    snippet: `<button data-kivi-open="your-clinic">Book an Appointment</button>\n<script src="https://app.kivihealth.example/embed.js"\n  data-clinic="your-clinic"\n  data-mode="popup"></script>`,
  },
  floating: {
    label: "Floating button",
    description: "Keep an unobtrusive persistent action button anchored in the corner across every clinic service page.",
    snippet: `<script src="https://app.kivihealth.example/embed.js"\n  data-clinic="your-clinic"\n  data-mode="floating"\n  data-label="Book Online"></script>`,
  },
} as const;

const FAQ_ITEMS = [
  {
    q: "Who is Kivi Health built for?",
    a: "Kivi Health is designed for single-location practices and multi-clinic healthcare groups across Dubai and India, including dental clinics, physiotherapy centres, dermatology practices and multi-speciality outpatient clinics.",
  },
  {
    q: "How do clinics get started?",
    a: "Platform administrators provision your clinic workspace, assign your plan or group, and email the clinic owner a single-use 7-day setup link to establish credentials and configure clinic hours.",
  },
  {
    q: "Can I embed booking on my existing website?",
    a: "Yes. Clinics can share a direct booking link or embed the scheduler directly into an existing website inline inside a page, inside a popup modal, or from a floating corner button.",
  },
  {
    q: "How are team roles and permissions handled?",
    a: "Kivi Health enforces role permissions on the server across every route. Clinics use Owner, Manager and Front Desk roles, while platform operations separate Super Admin, Support Agent and Billing Admin duties.",
  },
  {
    q: "Is patient data kept separate between clinics?",
    a: "Yes. Every clinic-scoped table is isolated using PostgreSQL Row-Level Security (RLS) so database sessions cannot cross tenant boundaries, paired with audit trails and session timeouts.",
  },
  {
    q: "What notifications are supported today?",
    a: "Transactional email notifications (invitations, booking confirmations, reminders, cancellations, password resets and security alerts) are active today over SMTP. SMS and WhatsApp messaging are planned for a later release and marked clearly as coming soon.",
  },
  {
    q: "How do I get access for my practice?",
    a: "Clinic access is rolling out after our platform administration launch. Use the Request a demo button to email our team with your practice locations and specialties.",
  },
];

const SPECIALTY_DEMOS = {
  Dental: {
    reasons: ["New Patient Exam & X-Ray", "Scaling & Polishing"],
    providers: ["First Available Clinician", "Dr. Nadia Al Mansoor"],
    slots: ["09:30", "11:00", "14:15", "16:30"],
  },
  Physiotherapy: {
    reasons: ["Sports Injury Assessment", "Follow-up Mobility Session"],
    providers: ["First Available Physiotherapist", "Dr. Arjun Menon"],
    slots: ["08:45", "10:30", "13:00", "17:15"],
  },
  Dermatology: {
    reasons: ["Skin Consultation", "Acne Follow-up Review"],
    providers: ["First Available Dermatologist", "Dr. Sara Nair"],
    slots: ["10:00", "12:15", "15:30", "18:00"],
  },
} as const;

type SpecialtyKey = keyof typeof SPECIALTY_DEMOS;

export function LandingPage({ contactEmail }: LandingPageProps) {
  const [specialty, setSpecialty] = useState<SpecialtyKey>("Dental");
  const [selectedReason, setSelectedReason] = useState(0);
  const [selectedProvider, setSelectedProvider] = useState(0);
  const [selectedSlot, setSelectedSlot] = useState("11:00");
  const [activeCapability, setActiveCapability] = useState("appointments");
  const [embedMode, setEmbedMode] = useState<keyof typeof EMBED_MODES>("inline");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const demo = SPECIALTY_DEMOS[specialty];
  const capability = CLINIC_CAPABILITIES.find((c) => c.id === activeCapability) ?? CLINIC_CAPABILITIES[0]!;
  const demoMailto = `mailto:${encodeURIComponent(contactEmail)}?subject=${encodeURIComponent("Kivi Health Demo Request")}`;

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#1A2B2A]">
      <header className="sticky top-0 z-40 border-b border-[#E2E5E1] bg-[#F7F6F2]/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <rect width="32" height="32" rx="8" fill="#0B2E2B" />
              <path d="M10 9.5v13M10 16l6.5-6.5M12.5 13.5L21 22.5" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="21.5" cy="10.5" r="2.5" fill="#F59E0B" />
            </svg>
            <span className="font-display text-lg font-bold tracking-tight text-[#0B2E2B]">Kivi Health</span>
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-7 text-sm font-medium text-[#364B49] md:flex">
            <a href="#how-it-works" className="transition hover:text-[#0B2E2B]">How it works</a>
            <a href="#for-clinics" className="transition hover:text-[#0B2E2B]">For clinics</a>
            <a href="#embed" className="transition hover:text-[#0B2E2B]">Website embed</a>
            <a href="#security" className="transition hover:text-[#0B2E2B]">Security</a>
            <a href="#faq" className="transition hover:text-[#0B2E2B]">FAQ</a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              href="/admin/login"
              className="rounded-lg px-3 py-1.5 text-xs font-semibold text-[#425553] transition hover:bg-[#EAECE8] hover:text-[#0B2E2B]"
            >
              Admin login
            </Link>
            <Link
              href="/clinic/login"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D4F4B] px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-[#0B2E2B]"
            >
              Clinic login
            </Link>
          </div>
        </div>
      </header>

      <main id="main">
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-4 pt-12 pb-16 sm:px-6 lg:pt-20 lg:pb-24">
          <div className="grid items-start gap-12 lg:grid-cols-12">
            <div className="lg:col-span-6 lg:pt-2">
              <h1 className="text-4xl font-bold tracking-tight text-[#0B2E2B] sm:text-5xl sm:leading-[1.08]">
                Clear online booking for multi-speciality clinics.
              </h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-[#3D504E]">
                Kivi Health connects your clinic website, front-desk appointment calendar and multi-location administration in one structured platform built for dental, physiotherapy and dermatology practices across Dubai and India.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/clinic/login"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0D4F4B] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0B2E2B]"
                >
                  Clinic login
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
                <a
                  href={demoMailto}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#C6CFC8] bg-white px-5 py-3 text-sm font-semibold text-[#0B2E2B] transition hover:border-[#0D4F4B] hover:bg-[#F7F6F2]"
                >
                  <Mail className="h-4 w-4 text-[#B45309]" aria-hidden />
                  Request a demo
                </a>
                <Link
                  href="/admin/login"
                  className="px-3 py-2 text-xs font-semibold text-[#4D605E] underline-offset-4 hover:text-[#0B2E2B] hover:underline"
                >
                  Admin login
                </Link>
              </div>

              <div className="mt-10 border-t border-[#DCE1DC] pt-6">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#526563]">Built for</p>
                <p className="mt-1.5 text-sm text-[#314543]">
                  Dental practices, physiotherapy clinics, dermatology centres and multi-location groups operating across Dubai and India.
                </p>
              </div>
            </div>

            {/* Interactive Patient Scheduler Wireframe Preview */}
            <div className="lg:col-span-6">
              <div className="overflow-hidden rounded-2xl border border-[#D4DBD5] bg-white shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6EAE6] bg-[#0B2E2B] px-5 py-3.5 text-white">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-amber-400" aria-hidden />
                    <span className="text-sm font-semibold">Interactive booking flow preview</span>
                  </div>
                  <div className="flex items-center gap-1 rounded-md bg-white/10 p-0.5">
                    {(Object.keys(SPECIALTY_DEMOS) as SpecialtyKey[]).map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setSpecialty(key);
                          setSelectedReason(0);
                          setSelectedProvider(0);
                          setSelectedSlot(SPECIALTY_DEMOS[key].slots[1]);
                        }}
                        className={cn(
                          "rounded px-2.5 py-1 text-xs font-medium transition",
                          specialty === key ? "bg-white text-[#0B2E2B]" : "text-slate-200 hover:text-white",
                        )}
                      >
                        {key}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-5 p-5 sm:p-6">
                  <div>
                    <p className="text-xs font-semibold text-[#526563]">Step 1: Reason for visit</p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {demo.reasons.map((r, i) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setSelectedReason(i)}
                          className={cn(
                            "rounded-lg border px-3.5 py-2.5 text-left text-sm font-medium transition",
                            selectedReason === i
                              ? "border-[#0D4F4B] bg-[#EEF5F4] text-[#0B2E2B]"
                              : "border-[#E2E5E1] bg-white text-[#3D504E] hover:border-[#B6C2BC]",
                          )}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-[#526563]">Step 2: Clinician preference</p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {demo.providers.map((p, i) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setSelectedProvider(i)}
                          className={cn(
                            "rounded-lg border px-3.5 py-2.5 text-left text-sm font-medium transition",
                            selectedProvider === i
                              ? "border-[#0D4F4B] bg-[#EEF5F4] text-[#0B2E2B]"
                              : "border-[#E2E5E1] bg-white text-[#3D504E] hover:border-[#B6C2BC]",
                          )}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-[#526563]">Step 3: Available slot (clinic time zone)</p>
                      <span className="font-mono text-xs text-[#526563]">30 min slot</span>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {demo.slots.map((slot) => (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => setSelectedSlot(slot)}
                          className={cn(
                            "rounded-lg border py-2 font-mono text-sm font-medium transition",
                            selectedSlot === slot
                              ? "border-[#0D4F4B] bg-[#0D4F4B] text-white"
                              : "border-[#E2E5E1] bg-[#F7F6F2] text-[#0B2E2B] hover:border-[#0D4F4B]",
                          )}
                        >
                          {slot}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#DCE1DC] bg-[#F7F6F2] p-3.5 text-xs text-[#314543]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#0B2E2B]">Confirmation summary preview</span>
                      <span className="font-mono text-[11px] text-[#0D4F4B]">Email manage link included</span>
                    </div>
                    <p className="mt-1">
                      {demo.reasons[selectedReason]} with {demo.providers[selectedProvider]} at {selectedSlot}. Patient receives an email confirmation link to reschedule or cancel directly.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How it works in 3 steps */}
        <section id="how-it-works" className="border-y border-[#E2E5E1] bg-white py-16 lg:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-bold tracking-tight text-[#0B2E2B]">How it works in three steps</h2>
              <p className="mt-3 text-base text-[#425553]">
                Every appointment flows cleanly from patient selection on your website to clinic team coordination and platform oversight.
              </p>
            </div>

            <ol className="mt-10 grid gap-8 border-t border-[#E6EAE6] pt-8 md:grid-cols-3">
              <li>
                <div className="flex items-center gap-2 text-sm font-semibold text-[#0D4F4B]">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#0D4F4B] font-mono text-xs text-white">1</span>
                  <span>Patient books online</span>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-[#425553]">
                  Patients pick a visit reason, choose a clinician or first available slot, submit details and receive an email confirmation with a secure reschedule or cancel link.
                </p>
              </li>
              <li>
                <div className="flex items-center gap-2 text-sm font-semibold text-[#0D4F4B]">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#0D4F4B] font-mono text-xs text-white">2</span>
                  <span>Clinic team confirms & manages</span>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-[#425553]">
                  Receptionists and managers inspect new bookings, manage doctor availability, adjust rules and review form conversion or marketing sources inside the clinic panel.
                </p>
              </li>
              <li>
                <div className="flex items-center gap-2 text-sm font-semibold text-[#0D4F4B]">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#0D4F4B] font-mono text-xs text-white">3</span>
                  <span>Platform keeps clinics organised</span>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-[#425553]">
                  Central administrators provision clinics, assign plans, manage feature flags, review audit trails and isolate every clinic inside its own tenant scope.
                </p>
              </li>
            </ol>
          </div>
        </section>

        {/* For patients */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <h2 className="text-3xl font-bold tracking-tight text-[#0B2E2B]">Designed for straightforward patient booking</h2>
              <p className="mt-4 text-base leading-relaxed text-[#425553]">
                Patients do not need to create an account or wait on phone hold to book a clinic visit.
              </p>
            </div>
            <div className="lg:col-span-7">
              <div className="divide-y divide-[#E2E5E1] rounded-2xl border border-[#DCE1DC] bg-white">
                <div className="flex items-start gap-4 p-5">
                  <Check className="mt-0.5 h-5 w-5 shrink-0 text-[#0D4F4B]" aria-hidden />
                  <div>
                    <h3 className="text-base font-semibold text-[#0B2E2B]">Choose the reason for visit</h3>
                    <p className="mt-1 text-sm text-[#425553]">Durations, patient type eligibility and pre-visit questions adapt automatically to the selected appointment reason.</p>
                  </div>
                </div>
                <div className="flex items-start gap-4 p-5">
                  <Users className="mt-0.5 h-5 w-5 shrink-0 text-[#0D4F4B]" aria-hidden />
                  <div>
                    <h3 className="text-base font-semibold text-[#0B2E2B]">Pick a doctor or first available</h3>
                    <p className="mt-1 text-sm text-[#425553]">Show clinician bios and photos or let patients take the earliest slot across qualifying providers and operatories.</p>
                  </div>
                </div>
                <div className="flex items-start gap-4 p-5">
                  <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#0D4F4B]" aria-hidden />
                  <div>
                    <h3 className="text-base font-semibold text-[#0B2E2B]">Select a day, confirm and receive an email link</h3>
                    <p className="mt-1 text-sm text-[#425553]">Confirmed visits generate an instant email with a signed link so the patient can reschedule or cancel within clinic rules.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* For clinics (interactive breakdown, no card-grid clutter) */}
        <section id="for-clinics" className="border-y border-[#E2E5E1] bg-white py-16 lg:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-bold tracking-tight text-[#0B2E2B]">Complete clinic workspace tools</h2>
              <p className="mt-3 text-base text-[#425553]">
                Inspect every workflow included in the clinic operations dashboard, from daily appointments to booking flow customization.
              </p>
            </div>

            <div className="mt-10 grid gap-8 lg:grid-cols-12">
              <div className="space-y-1.5 lg:col-span-5" role="tablist" aria-label="Clinic workspace capabilities">
                {CLINIC_CAPABILITIES.map((item) => {
                  const active = item.id === capability.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveCapability(item.id)}
                      className={cn(
                        "flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition",
                        active
                          ? "border-[#0D4F4B] bg-[#0B2E2B] text-white"
                          : "border-[#E2E5E1] bg-[#F7F6F2] text-[#0B2E2B] hover:border-[#0D4F4B]",
                      )}
                    >
                      <span className="text-sm font-semibold">{item.label}</span>
                      <ArrowRight className={cn("h-4 w-4", active ? "text-amber-400" : "text-[#526563]")} aria-hidden />
                    </button>
                  );
                })}
              </div>

              <div className="lg:col-span-7">
                <div className="h-full rounded-2xl border border-[#DCE1DC] bg-[#F7F6F2] p-6 sm:p-8" role="tabpanel">
                  <p className="font-mono text-xs uppercase tracking-wide text-[#0D4F4B]">{capability.detailTitle}</p>
                  <h3 className="mt-2 text-2xl font-bold text-[#0B2E2B]">{capability.label}</h3>
                  <p className="mt-2 text-base text-[#3D504E]">{capability.summary}</p>

                  <dl className="mt-6 divide-y divide-[#DCE1DC] rounded-xl border border-[#DCE1DC] bg-white">
                    {capability.rows.map((r) => (
                      <div key={r.k} className="grid gap-1 px-4 py-3.5 sm:grid-cols-12 sm:gap-4">
                        <dt className="text-sm font-semibold text-[#0B2E2B] sm:col-span-5">{r.k}</dt>
                        <dd className="text-sm text-[#425553] sm:col-span-7">{r.v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Website embed */}
        <section id="embed" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
          <div className="grid items-start gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <h2 className="text-3xl font-bold tracking-tight text-[#0B2E2B]">Embed on your own website</h2>
              <p className="mt-3 text-base leading-relaxed text-[#425553]">
                Keep visitors on your clinic website with three flexible integration options. Choose inline placement, a modal popup or an always-visible corner button.
              </p>

              <div className="mt-6 flex flex-wrap gap-2">
                {(Object.keys(EMBED_MODES) as (keyof typeof EMBED_MODES)[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setEmbedMode(m)}
                    className={cn(
                      "rounded-lg border px-3.5 py-2 text-sm font-semibold transition",
                      embedMode === m
                        ? "border-[#0D4F4B] bg-[#0D4F4B] text-white"
                        : "border-[#CBD3CD] bg-white text-[#0B2E2B] hover:border-[#0D4F4B]",
                    )}
                  >
                    {EMBED_MODES[m].label}
                  </button>
                ))}
              </div>

              <p className="mt-4 text-sm text-[#3D504E]">{EMBED_MODES[embedMode].description}</p>

              <pre className="mt-4 overflow-x-auto rounded-xl border border-[#D4DBD5] bg-[#0B2E2B] p-4 font-mono text-xs leading-relaxed text-emerald-100">
                <code>{EMBED_MODES[embedMode].snippet}</code>
              </pre>
            </div>

            <div className="lg:col-span-7">
              <div className="overflow-hidden rounded-2xl border border-[#DCE1DC] bg-white shadow-sm">
                <div className="flex items-center gap-2 border-b border-[#E6EAE6] bg-[#F1F3F0] px-4 py-2.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#CBD3CD]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#CBD3CD]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#CBD3CD]" />
                  <span className="ml-2 rounded bg-white px-2.5 py-0.5 font-mono text-xs text-[#526563]">yourclinic.com/appointments</span>
                </div>

                <div className="relative min-h-[300px] bg-[#FAF9F6] p-6">
                  <div className="flex items-center justify-between border-b border-[#E6EAE6] pb-3">
                    <div className="h-3.5 w-32 rounded bg-[#D7DFD9]" />
                    <div className="flex gap-3">
                      <div className="h-2.5 w-12 rounded bg-[#E6EAE6]" />
                      <div className="h-2.5 w-12 rounded bg-[#E6EAE6]" />
                    </div>
                  </div>

                  {embedMode === "inline" && (
                    <div className="mt-5 rounded-xl border border-[#0D4F4B]/30 bg-white p-5">
                      <p className="font-mono text-xs font-semibold text-[#0D4F4B]">Inline embed container</p>
                      <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                        <div className="rounded-lg border border-[#DCE1DC] bg-[#F7F6F2] p-3 text-xs font-medium text-[#0B2E2B]">Check-up / Consultation</div>
                        <div className="rounded-lg border border-[#DCE1DC] bg-[#F7F6F2] p-3 text-xs font-medium text-[#0B2E2B]">Follow-up Appointment</div>
                      </div>
                      <div className="mt-3 h-9 w-40 rounded-md bg-[#0D4F4B]" />
                    </div>
                  )}

                  {embedMode === "popup" && (
                    <div className="relative mt-5 space-y-3">
                      <div className="h-4 w-48 rounded bg-[#DCE1DC]" />
                      <div className="h-3 w-80 max-w-full rounded bg-[#E6EAE6]" />
                      <div className="mx-auto mt-2 max-w-sm rounded-xl border border-[#0D4F4B] bg-white p-5 shadow-lg">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[#0B2E2B]">Book Online Modal</span>
                          <span className="font-mono text-xs text-[#526563]">ESC</span>
                        </div>
                        <div className="mt-3 space-y-2">
                          <div className="h-8 rounded border border-[#DCE1DC] bg-[#F7F6F2]" />
                          <div className="h-8 rounded bg-[#0D4F4B]" />
                        </div>
                      </div>
                    </div>
                  )}

                  {embedMode === "floating" && (
                    <div className="mt-5 space-y-3">
                      <div className="h-4 w-56 rounded bg-[#DCE1DC]" />
                      <div className="h-3 w-full rounded bg-[#E6EAE6]" />
                      <div className="h-3 w-4/5 rounded bg-[#E6EAE6]" />
                      <div className="h-24 w-full rounded-lg border border-dashed border-[#CBD3CD] bg-white" />
                      <div className="absolute right-5 bottom-5 inline-flex items-center gap-2 rounded-full bg-[#0D4F4B] px-4 py-2.5 text-xs font-semibold text-white shadow-md">
                        <Calendar className="h-3.5 w-3.5" aria-hidden />
                        Book Online
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Multi-location groups, Security & Notifications */}
        <section id="security" className="border-y border-[#E2E5E1] bg-white py-16 lg:py-20">
          <div className="mx-auto max-w-6xl space-y-12 px-4 sm:px-6">
            <div className="grid gap-10 lg:grid-cols-2">
              <div className="rounded-2xl border border-[#DCE1DC] bg-[#F7F6F2] p-6 sm:p-8">
                <h2 className="text-2xl font-bold text-[#0B2E2B]">For multi-location groups</h2>
                <p className="mt-3 text-base leading-relaxed text-[#425553]">
                  Manage dental, physio or dermatology branches under unified Clinic Groups. Keep per-location hours, providers and feature overrides while centralizing plan billing and platform administration.
                </p>
                <ul className="mt-5 space-y-2 text-sm text-[#314543]">
                  <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[#0D4F4B]" aria-hidden /> Group contacts and multi-branch clinic directories</li>
                  <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[#0D4F4B]" aria-hidden /> Per-clinic feature flags alongside platform defaults</li>
                  <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[#0D4F4B]" aria-hidden /> Standard global libraries for reasons, carriers and email templates</li>
                </ul>
              </div>

              <div className="rounded-2xl border border-[#DCE1DC] bg-[#F7F6F2] p-6 sm:p-8">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="h-6 w-6 text-[#0D4F4B]" aria-hidden />
                  <h2 className="text-2xl font-bold text-[#0B2E2B]">Security and clinic data isolation</h2>
                </div>
                <p className="mt-3 text-base leading-relaxed text-[#425553]">
                  Healthcare data demands strict boundary enforcement at both the application and database layers.
                </p>
                <ul className="mt-5 space-y-2 text-sm text-[#314543]">
                  <li className="flex items-center gap-2"><Lock className="h-4 w-4 text-[#0D4F4B]" aria-hidden /> Mandatory TOTP two-factor authentication and recovery codes</li>
                  <li className="flex items-center gap-2"><Lock className="h-4 w-4 text-[#0D4F4B]" aria-hidden /> Role-based server authorization on every endpoint</li>
                  <li className="flex items-center gap-2"><Lock className="h-4 w-4 text-[#0D4F4B]" aria-hidden /> PostgreSQL Row-Level Security separating clinic tenants</li>
                  <li className="flex items-center gap-2"><Lock className="h-4 w-4 text-[#0D4F4B]" aria-hidden /> Idle session timeouts, re-auth prompts and append-only audit logs</li>
                </ul>
              </div>
            </div>

            {/* Honest notifications section */}
            <div className="rounded-2xl border border-[#DCE1DC] bg-[#0B2E2B] p-6 text-white sm:p-8">
              <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
                <div className="lg:col-span-7">
                  <h2 className="text-2xl font-bold">Notifications built for reliable delivery</h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-200">
                    Transactional emails handle invitations, booking confirmations, reminders, cancellations and security notices over SMTP today with queued retries.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3 lg:col-span-5 lg:justify-end">
                  <div className="rounded-lg border border-emerald-400/40 bg-emerald-950/60 px-4 py-2.5 text-sm">
                    <span className="font-semibold text-white">Email (SMTP)</span>
                    <span className="ml-2 font-mono text-xs text-emerald-300">Active today</span>
                  </div>
                  <div className="rounded-lg border border-amber-400/40 bg-amber-950/40 px-4 py-2.5 text-sm">
                    <span className="font-semibold text-white">SMS &amp; WhatsApp</span>
                    <span className="ml-2 rounded bg-amber-400/20 px-1.5 py-0.5 font-mono text-xs text-amber-200">Coming soon</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:py-20">
          <h2 className="text-3xl font-bold tracking-tight text-[#0B2E2B]">Frequently asked questions</h2>
          <div className="mt-8 divide-y divide-[#DCE1DC] rounded-2xl border border-[#DCE1DC] bg-white">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left text-base font-semibold text-[#0B2E2B] transition hover:bg-[#FAF9F6]"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={cn("h-5 w-5 shrink-0 text-[#526563] transition-transform", isOpen && "rotate-180")}
                      aria-hidden
                    />
                  </button>
                  {isOpen && <p className="px-6 pb-5 text-sm leading-relaxed text-[#425553]">{item.a}</p>}
                </div>
              );
            })}
          </div>
        </section>

        {/* Final CTA */}
        <section className="border-t border-[#DCE1DC] bg-[#EAECE8] py-14">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 sm:px-6 lg:flex-row lg:items-center">
            <div>
              <h2 className="text-2xl font-bold text-[#0B2E2B]">Ready to organise online booking across your clinics?</h2>
              <p className="mt-1.5 text-base text-[#3D504E]">Reach out for a live walkthrough of the platform operations and clinic scheduling experience.</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href={demoMailto}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0D4F4B] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#0B2E2B]"
              >
                <Mail className="h-4 w-4" aria-hidden />
                Request a demo
              </a>
              <Link
                href="/clinic/login"
                className="rounded-lg border border-[#B8C2BC] bg-white px-5 py-3 text-sm font-semibold text-[#0B2E2B] transition hover:border-[#0D4F4B]"
              >
                Clinic login
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#DCE1DC] bg-[#0B2E2B] py-12 text-slate-200">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-8 px-4 sm:flex-row sm:px-6">
          <div>
            <p className="font-display text-lg font-bold text-white">Kivi Health Booking Platform</p>
            <p className="mt-1.5 text-sm text-slate-300">Multi-clinic online appointment scheduling for Dubai and India healthcare teams.</p>
            <p className="mt-3 text-sm">
              Contact:{" "}
              <a href={demoMailto} className="font-medium text-amber-300 underline underline-offset-4">
                {contactEmail}
              </a>
            </p>
          </div>
          <div className="flex flex-wrap gap-6 text-sm">
            <Link href="/clinic/login" className="hover:text-white">Clinic login</Link>
            <Link href="/admin/login" className="hover:text-white">Admin login</Link>
            <Link href="/privacy" className="hover:text-white">Privacy policy</Link>
            <Link href="/terms" className="hover:text-white">Terms of service</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
