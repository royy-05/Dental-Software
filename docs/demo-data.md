# Demo Data Guide

This document describes the opt-in demo dataset created by `npm run demo:seed`.
Full details on safety rules and commands are also in `README.md`.

## Safety guarantees

- All demo users and demo clinics are tagged with `is_demo = true` (`User.isDemo`, `Clinic.isDemo`).
- Demo scripts refuse to run unless `DEMO_DATA_ENABLED=true`.
- When `NODE_ENV=production`, demo scripts also require `DEMO_ALLOW_PRODUCTION=true` and a database name containing `demo` in `DIRECT_DATABASE_URL`.
- `demo:seed` refuses to run if non-demo clinics already exist unless `DEMO_ALLOW_MIXED=true`.
- `demo:reset` prints counts first and requires `--yes` to delete. It only deletes `isDemo` clinics (with cascades), `isDemo` users, widget/email rows tied to demo clinics, and `demo_*` plans/libraries/templates. It never deletes non-demo rows or `audit_logs`.
- All demo addresses use `@demo.kivihealth.test`. Both the email queue (`src/server/jobs/deliver.ts`) and SMTP driver (`src/server/messaging/email.ts`) skip recipients ending in `.test`, `.invalid`, or `example.com` and mark them `skipped: demo address`.
- Demo credentials are written to `./demo-credentials.txt` (gitignored) and never committed to git.
- Admin and clinic headers display a slim `Demo data` badge whenever the signed-in user or opened clinic has `isDemo=true`.

## Demo accounts

All demo users share the password configured in `DEMO_PASSWORD` (minimum 12 characters).

- Platform (2FA pre-enrolled with `DEMO_TOTP_SECRET` or a generated base32 secret):
  - `demo.support@demo.kivihealth.test` (`support_agent`)
  - `demo.billing@demo.kivihealth.test` (`billing_admin`)
- Clinic staff (optional 2FA left off):
  - Per populated clinic: `owner.<prefix>@demo.kivihealth.test`, `manager.<prefix>@demo.kivihealth.test`, `desk.<prefix>@demo.kivihealth.test`
  - Empty clinic (`Greenfield Family Clinic`): pending `clinic_owner` invite for `owner.greenfield@demo.kivihealth.test` (invite URL printed at seed time and saved in `./demo-credentials.txt`).

## Seeded clinics

1. **Bright Smile Dental** (`bright-smile-dental`, custom slug `bright-smile`): Dubai (`Asia/Dubai`, `AED`), dental, 5 providers, ~220 patients, 10 visit reasons, 5 fictional insurers, group `Gulf Dental Care Group`, plan `Scale`, theme `full_page`.
2. **Palm Family Dental** (`palm-family-dental`, custom slug `palm-dental`): Abu Dhabi (`Asia/Dubai`, `AED`), dental, 3 providers, ~165 patients, 8 visit reasons, 4 fictional insurers, group `Gulf Dental Care Group`, plan `Growth`, theme `compact`.
3. **Motion Physio & Rehab** (`motion-physio-rehab`, custom slug `motion-physio`): Dubai (`Asia/Dubai`, `AED`), physiotherapy, 4 providers, ~185 patients, 9 visit reasons, 4 fictional insurers, plan `Growth`, theme `reason_first`.
4. **Clear Skin Dermatology** (`clear-skin-dermatology`, custom slug `clear-skin`): Mumbai (`Asia/Kolkata`, `INR`), dermatology, 4 providers, ~205 patients, 10 visit reasons, 5 fictional insurers, plan `Scale`, theme `full_page`.
5. **Greenfield Family Clinic** (`greenfield-family-clinic`): Pune (`Asia/Kolkata`, `INR`), dental, freshly registered and empty with a pending owner invite.

## Seeded clinic data (clinics 1 to 4)

- Regional opening hours (UAE: Sat to Thu with short Friday; India: Mon to Sat), holidays, operatories, breaks, and planned provider leave.
- Visit reasons with durations, prices, and per-reason custom questions on selected reasons.
- Fictional insurance plans (`ClinicInsurance`).
- Published booking flow with clinic-specific enabled steps, a custom intake field, and a new-patient condition rule.
- Lightly customized booking email templates.
- 165 to 220 unique fictional patients per clinic with region-appropriate names and fictional phone numbers.
- Appointments spanning roughly 60 days past to 30 days ahead without provider overlap, weighted mid-week with lunchtime dips, mixed statuses (completed/confirmed, cancelled, no-show, pending), notes, insurance, and intake answers.
- Attribution across Google Ads (`utm_*`, `gclid`), Instagram (`fbclid`), Google Business Profile, website referrers (3 referrers per clinic), direct, and manual staff bookings.
- Ad spend records for the current and prior 2 months.
- Widget sessions and step events (320 sessions per clinic) producing a realistic drop-off funnel for Form Analytics.
- 3 to 5 support tickets per clinic in mixed statuses with replies.
- Sample email delivery log entries (`delivered`, `skipped: demo address`, and a couple `failed`).

## Seeded platform data

- Group: `Gulf Dental Care Group` linking Bright Smile Dental and Palm Family Dental.
- Demo plans: `demo_starter`, `demo_growth`, `demo_scale`.
- Invoices: paid, open (due), and 2 overdue records across clinics using AED and INR.
- Feature flag overrides on Bright Smile Dental (`custom_domain=true`) and Clear Skin Dermatology (`rwg=true`).
- Global libraries: 18 visit reasons (`demo_lr_*`), 12 fictional insurance carriers (`demo_car_*`), and 8 message templates (`demo_tpl_*`).
- One normal audit entry: `Demo data loaded` (current timestamp, not backdated).

## Skipped items (not in current schema)

- **Provider-insurance links**: there is no `ProviderInsurance` join table in `prisma/schema.prisma`, so insurance carriers are seeded at clinic level only (`ClinicInsurance`).
- **SMS and WhatsApp**: messaging remains email-only.

## Running the demo seed in Docker

The production Docker image includes `scripts/`, `prisma/`, `prisma.config.ts`, `tsx`, and the `prisma` CLI (without `.env` files or `demo-credentials.txt`).

Seed or refresh demo data inside the worker container:

```bash
docker compose -f docker-compose.prod.yml run --rm -T worker npm run demo:seed
```

Reset demo data (deletes only demo rows):

```bash
docker compose -f docker-compose.prod.yml run --rm -T worker npm run demo:reset -- --yes
```

Use `DEMO_CREDENTIALS_FILE` if you want `demo:seed` to write credentials to a custom writable path (default `./demo-credentials.txt`). The full login table is always printed to stdout.
