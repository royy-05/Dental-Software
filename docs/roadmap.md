# Kivi Health Product Roadmap

This roadmap captures staged capabilities after the Public Landing Page and Super Admin Platform launch.

## Current Phase (Complete in codebase)

- Public marketing landing page (`/`), legal draft pages (`/privacy`, `/terms`), SEO sitemap and robots rules.
- Super Admin authentication & security: Argon2id passwords, rate limiting & lockouts, mandatory TOTP 2FA with 10 single-use recovery codes, password reset by email, 7-day user/owner invites, active session management, login alerts, 10-minute re-authentication for sensitive actions.
- Platform authorization: `super_admin`, `support_agent` and `billing_admin` roles enforced server-side via `src/lib/permissions.ts` and `handler()`, plus tamper-resistant append-only `audit_logs` trigger.
- Complete 13-tab Super Admin workspace: Overview, Clinics (with CSV import preview/confirm and clone), Groups, Plans & Billing (manual billing + CSV export), Feature flags, Platform users & roles matrix, Global Libraries, Messaging (SMTP/console email templates + logs), Support desk, Platform analytics, Impersonation controls, Audit log, System health.
- Transactional email over SMTP (`nodemailer`) with console fallback when `SMTP_HOST` is blank and pg-boss retries.

## Next Phases

### 1. Clinic Panel & Clinic Login
- Enable `FEATURES.clinicLogin` and `FEATURES.clinicPanel` in `src/lib/features.ts`.
- Activate `/clinic/login` and clinic team management for `clinic_owner`, `clinic_manager` and `front_desk`.
- Turn on audited clinic impersonation (`Start impersonation session`) from the Admin Panel.
- Expose clinic-facing support tickets inside the clinic panel.

### 2. Patient Booking Widget & Embed Flow
- Enable `FEATURES.patientWidget` and `FEATURES.embedDemo` in `src/lib/features.ts`.
- Launch clinic-specific `/book/[slug]` and `/book/[customSlug]` links with manage/reschedule/cancel links, 5-minute slot holds and iframe/popup/floating website embed script.

### 3. SMS & WhatsApp Notifications
- Enable `FEATURES.sms` and `FEATURES.whatsapp` once provider agreements (Twilio, MSG91, WhatsApp Business API) and DLT/10DLC compliance are ready.
- Support SMS quiet hours, two-way STOP/opt-out webhook handling, optional patient SMS reminders and clinic SMS alerts.

### 4. Attribution, Conversion Tracking & Payment Gateway
- Connect ad conversion tracking (Google Ads / Meta Pixel / GA4 events without PHI leakage) and monthly clinic report emails.
- Enable `FEATURES.billingGateway` with Stripe / Razorpay checkout, automatic subscription billing and invoice webhooks.
