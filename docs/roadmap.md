# Kivi Health Product Roadmap

This roadmap captures staged capabilities after the Public Landing Page and Super Admin Platform launch.

## Completed Phases

### 1. Public Landing Page & Super Admin Platform (Complete)
- Public marketing landing page (`/`), legal draft pages (`/privacy`, `/terms`), SEO sitemap and robots rules.
- Super Admin authentication & security: Argon2id passwords, rate limiting & lockouts, mandatory TOTP 2FA with 10 single-use recovery codes, password reset by email, 7-day user/owner invites, active session management, login alerts, 10-minute re-authentication for sensitive actions.
- Platform authorization: `super_admin`, `support_agent` and `billing_admin` roles enforced server-side via `src/lib/permissions.ts` and `handler()`, plus tamper-resistant append-only `audit_logs` trigger.
- Complete 13-tab Super Admin workspace: Overview, Clinics (with CSV import preview/confirm and clone), Groups, Plans & Billing (manual billing + CSV export), Feature flags, Platform users & roles matrix, Global Libraries, Messaging (SMTP/console email templates + logs), Support desk, Platform analytics, Impersonation controls, Audit log, System health.
- Transactional email over SMTP (`nodemailer`) with console fallback when `SMTP_HOST` is blank and pg-boss retries.

### 2. Clinic Panel & Team Authentication (Complete)
- Activated `FEATURES.clinicLogin` and `FEATURES.clinicPanel` in `src/lib/features.ts`, keeping `/book/*` and `/embed-demo` gated for the upcoming widget phase.
- Portal isolation across `/clinic/login` vs `/admin/login`, mandatory TOTP 2FA + 10 recovery codes, 7-day clinic owner & staff invite activation (`/clinic/invite/[token]`), password resets, multi-clinic picker/switcher, and suspended-clinic lockout with session revocation.
- Slug-scoped dashboard (`/clinic/[slug]/*`) with `ClinicSlugHistory` redirects, strict server-side membership checks (404 when unauthorized/non-existent), read-only Admin Impersonation launch with persistent exit banner, and `clinic_owner`, `clinic_manager`, and `front_desk` role enforcement.
- Full 14-tab Clinic Dashboard: Overview (metrics + 6-step setup checklist), Appointments (list filters, Day/Week per-provider calendar with drag-to-reschedule, manual booking, transactional booking engine, internal notes, CSV export), Patients (search, duplicate detection, profile drawer, soft delete, CSV), Providers (drag reorder, photo URL with upload placeholder note), Schedule (multi-range weekly hours per provider & location, breaks, date overrides, holidays, slot preview), Visit reasons (with platform library import), Locations, Insurances, Booking widget settings (rules + preview script tag), Templates (email-only overrides + SMS/WhatsApp "Coming later"), Analytics (Recharts + CSV), Team, Settings (slug change, view-only plan & invoices, clinic audit log, deletion request ticket), Support, and Account.

### 3. Patient Booking Page, Widget Embed & Manage Booking (Complete)
- Enabled `FEATURES.bookingPage` and `FEATURES.widget` (`embedDemo` restricted to non-production).
- Public clinic profile & booking page at `/book/[slug]` with SEO metadata, OpenGraph tags, canonical URLs, `Dentist` / `MedicalClinic` JSON-LD, live clinics in `sitemap.xml`, `noindex` when not booking-ready, and historical slug redirects.
- Shared accessible `BookingFlow` with patient i18n dictionary (`src/i18n/patient/en.ts`, `t()` helper, Indian script `Noto Sans` font fallbacks), multi-location filtering, "Any available" provider slot merging, 5-minute slot holds, 6-digit email verification bound to `widgetSession` for 30 min, idempotent booking submission, and `.ics` calendar downloads.
- Manage booking flow at `/book/[slug]/manage/[token]` backed by single-active hashed `ManageToken` valid until appointment end, cutoff enforcement, patient reschedule/cancel emails + `.ics` attachments, 24h `pg-boss` reminder scheduling, and clinic alerts.
- Zero-dependency `/embed.js` loader supporting `inline`, `popup`, and floating `button` modes with Escape/focus-trapped modal, `kivi:` postMessage protocol, UTM/referrer tracking hook, and dynamic per-clinic CSP `frame-ancestors` on `/widget/[slug]`.

## Next Phases

### 1. Automation, Conversion Tracking & Messaging Channels
- Wire `src/lib/tracking.ts` hooks to clinic-configured Google Ads, Meta Pixel, and GA4 events (without PHI leakage) and automated monthly report emails.
- Enable `FEATURES.sms` and `FEATURES.whatsapp` with Twilio / MSG91 / WhatsApp Business API drivers, SMS quiet hours, and two-way STOP/opt-out handling.
- Enable `FEATURES.billingGateway` with Stripe / Razorpay subscription checkout and invoice webhooks.

### 2. Indian Language Support for Patients
- Add additional patient i18n dictionaries under `src/i18n/patient/` (Hindi, Marathi, Gujarati, Bengali, Tamil, Telugu, Kannada, Malayalam, Punjabi) matching the existing `PatientDictionary` keys and font fallbacks.
