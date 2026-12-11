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

## Next Phases

### 1. Patient Booking Widget & Embed Flow
- Enable `FEATURES.patientWidget` and `FEATURES.embedDemo` in `src/lib/features.ts`.
- Launch clinic-specific `/book/[slug]` and `/book/[customSlug]` links with manage/reschedule/cancel links, 5-minute slot holds and iframe/popup/floating website embed script.

### 2. SMS & WhatsApp Notifications
- Enable `FEATURES.sms` and `FEATURES.whatsapp` once provider agreements (Twilio, MSG91, WhatsApp Business API) and DLT/10DLC compliance are ready.
- Support SMS quiet hours, two-way STOP/opt-out webhook handling, optional patient SMS reminders and clinic SMS alerts.

### 3. Attribution, Conversion Tracking & Payment Gateway
- Connect ad conversion tracking (Google Ads / Meta Pixel / GA4 events without PHI leakage) and monthly clinic report emails.
- Enable `FEATURES.billingGateway` with Stripe / Razorpay checkout, automatic subscription billing and invoice webhooks.
