# Kivi Health Booking Platform

A multi-clinic healthcare appointment booking SaaS designed for practices across Dubai and India, including dental, physiotherapy, dermatology and multi-location groups.

Spec reference: [`docs/spec.txt`](docs/spec.txt) | Roadmap: [`docs/roadmap.md`](docs/roadmap.md) | API: [`docs/api.md`](docs/api.md) | Decisions: [`docs/assumptions.md`](docs/assumptions.md)

## Quick Start (Automated for Windows, macOS & Linux)

Requirements: Node.js 22+, npm, Docker Desktop (for PostgreSQL).

1. Install dependencies:
   ```powershell
   npm install
   ```
2. Configure environment variables (`.env`):
   Run setup once to generate `.env` (with crypto secrets) and boot Postgres, OR copy `.env.example` to `.env` first:
   ```powershell
   npm run setup
   ```
   Open `.env` and ensure you configure your initial super admin credentials, public contact email and optional SMTP settings:
   - `PUBLIC_CONTACT_EMAIL`: displayed in the landing page "Request a demo" `mailto:` links and legal notices
   - `SUPER_ADMIN_EMAIL`: email for the initial platform Super Admin account
   - `SUPER_ADMIN_NAME`: display name for the initial platform Super Admin
   - `SUPER_ADMIN_PASSWORD`: initial password (minimum 12 characters, never overwritten if user already exists)
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`

3. Re-seed after changing `SUPER_ADMIN_*` (only needed if `.env` was edited after initial `setup`):
   ```powershell
   npm run db:seed
   ```

4. Start the Next.js server and pg-boss worker in two terminal windows:

   **Terminal 1 (Next.js web app):**
   ```powershell
   npm run dev
   ```

   **Terminal 2 (pg-boss background worker for queued emails & schedules):**
   ```powershell
   npm run worker
   ```

Open `http://localhost:3000` in your browser for the public landing page, or `http://localhost:3000/admin/login` for the Super Admin Portal.

## First Super Admin Login & 2FA Setup

1. Seed creates **only one user**: your initial `super_admin` (`SUPER_ADMIN_EMAIL`) plus the three plain plans (`Starter`, `Growth`, `Scale`, price `0`), default platform settings, feature flags and global email templates. No fake patients, demo clinics or test passwords are seeded.
2. Visit `/admin/login` and sign in with `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD`.
3. Every platform user must complete TOTP 2FA setup on first login: scan the QR code or copy the manual key, verify a 6-digit code and store the 10 single-use recovery codes shown once.

## Testing Email With the Console Driver

When `SMTP_HOST` is left empty in `.env`, Kivi Health automatically switches to its built-in **console email driver**:
- Queueing an invite (platform user or clinic owner), password reset, new device login notice, ticket reply or test email outputs the full rendered message and action link (`APP_BASE_URL/admin/...`) directly to the terminal running `npm run worker` (or `npm run dev` on direct triggers).
- Inside `/admin/system`, click **Send test email** (or inspect `/admin/messaging`) to verify delivery status and retry failed jobs.
- To send real emails, set `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` and `EMAIL_FROM` in `.env` and restart the server and worker.

## Resetting the Database (`db:reset`)

To drop all tables/data, re-run Prisma migrations, recreate the pg-boss schema and run the clean idempotent seed:

```powershell
$env:CONFIRM_DB_RESET="YES"
npm run db:reset
```

`scripts/db-reset.cjs` enforces a confirmation check and **refuses to run when `NODE_ENV=production`**.

## Environment Variables

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Runtime URL using `kivi_app` RLS role |
| `DIRECT_DATABASE_URL` | Yes | Owner migration URL (`kivi`) |
| `TEST_DATABASE_URL` / `TEST_DIRECT_DATABASE_URL` | Tests | Dedicated test DB URLs |
| `POSTGRES_PORT` | Docker | Host port exposed by `docker-compose.yml` (match port in DB URLs) |
| `AUTH_SECRET`, `APP_ENCRYPTION_KEY`, `LINK_SIGNING_SECRET` | Yes | High-entropy random secrets (`>= 32` chars) |
| `APP_BASE_URL` | Yes | Base URL used in email invite/reset links (e.g. `http://localhost:3000`) |
| `PUBLIC_CONTACT_EMAIL` | Yes | Contact email for landing page demo requests and legal drafts |
| `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_NAME`, `SUPER_ADMIN_PASSWORD` | Seed | Initial Super Admin (password min 12 chars) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Optional | Leave `SMTP_HOST` blank to print full emails in console |
| `TRUST_PROXY`, `TRUST_PROXY_HOPS` | Optional | Keep `TRUST_PROXY="false"` locally; set `"true"` behind a reverse proxy |
| `EMBED_ALLOWED_ORIGINS` | Optional | Comma/space-separated frame ancestors for future widget embeds |
| `APP_VERSION` | Optional | Shown in System health tab (defaults to `0.1.0`) |

## Manual Windows Setup (Step-by-Step)

1. Start Docker Postgres:
   ```powershell
   docker compose up -d
   ```
2. Copy `.env.example` to `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```
   Generate 32-byte keys with Node crypto (no bash or OpenSSL needed):
   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```
   Set `AUTH_SECRET`, `APP_ENCRYPTION_KEY`, `LINK_SIGNING_SECRET`, `SUPER_ADMIN_*` and `PUBLIC_CONTACT_EMAIL` in `.env`.
   If port `5432` is already occupied, set `POSTGRES_PORT="55432"` and update the port in all 4 database URLs to `55432`.
3. Install packages & generate Prisma Client:
   ```powershell
   npm install
   npx prisma generate
   ```
4. Apply migrations, pg-boss setup and clean seed:
   ```powershell
   npm run db:setup
   ```
5. Start web server and worker:
   ```powershell
   npm run dev
   # Second terminal:
   npm run worker
   ```

## Troubleshooting

### 1. Port already in use (`bind: address already in use`)
- Set `POSTGRES_PORT="55432"` (or another free port) in `.env` and match the port in `DATABASE_URL`, `DIRECT_DATABASE_URL`, `TEST_DATABASE_URL`, and `TEST_DIRECT_DATABASE_URL`.
- Restart Docker:
  ```powershell
  docker compose down
  docker compose up -d
  ```

### 2. Docker not running
- Launch **Docker Desktop** from the Windows Start menu, wait for the tray icon to report **Engine running**, confirm **WSL 2 based engine** is enabled in General settings, and retry `docker compose up -d`.

### 3. P1000 Authentication Error (`Authentication failed for kivi_app`)
- Ensure `docker/postgres-init.sh` has LF endings (`.gitattributes` enforces this) or run:
  ```powershell
  docker exec -i dental-software-db-1 psql -U kivi -d kivi -c "ALTER ROLE kivi_app WITH LOGIN PASSWORD 'kivi_app_local_only';"
  ```

### 4. EPERM Errors inside OneDrive Folder
- Pause OneDrive syncing for 2 hours from the taskbar icon during heavy installs or builds. If stale locks occur in `.next`, remove `.next` and restart `npm run dev`.

## Active vs Staged Routes

- `/` : Public landing page
- `/privacy`, `/terms` : Legal draft notices
- `/admin/login`, `/admin/invite/[token]`, `/admin/forgot-password`, `/admin/reset-password/[token]` : Super Admin authentication & mandatory 2FA onboarding
- `/admin/*` : 13-tab Super Admin Portal + `/admin/account` profile menu
- `/clinic/login`, `/clinic/invite/[token]`, `/clinic/forgot-password`, `/clinic/reset-password/[token]` : Clinic staff authentication, invite activation & mandatory 2FA setup
- `/clinic`, `/clinic/[slug]/*` : 14-tab Clinic Dashboard + `/clinic/[slug]/account` (requires active clinic membership or audited read-only impersonation)
- `/book/[slug]` & `/book/[slug]/manage/[token]` : Public SEO clinic profile, online booking flow, and patient manage/reschedule/cancel flow
- `/widget/[slug]` & `/embed.js` : Embeddable booking widget (inline, popup trigger, and floating button modes) restricted to configured HTTPS `allowedOrigins` + `EMBED_ALLOWED_ORIGINS`
- `/embed-demo` : Non-production internal embed test harness (returns 404 when `NODE_ENV=production`)

## Testing Online Booking & Website Embedding Locally

1. Ensure the clinic has at least one active **Location**, one active online **Provider** with **Schedule** hours, and one linked active **Visit reason**, and enable the widget under **Clinic -> Booking widget**.
2. Visit `http://localhost:3000/book/<slug>` to view the public clinic profile and book an appointment.
3. On the Email Verification step, check the `npm run dev` / `npm run worker` terminal output (when `SMTP_HOST` is blank) for the 6-digit verification code email (`booking_verification_code`).
4. Once confirmed, inspect the console terminal for the confirmation email (`booking_confirmed` or `booking_pending`, including an `appointment.ics` attachment when confirmed) containing your private `/book/<slug>/manage/<token>` link.
5. Open the manage link to reschedule or cancel within the clinic's cutoff window, and visit `/embed-demo` (non-production only) to test `/embed.js` across inline, popup, and floating button modes.

## Clinic Onboarding & Testing Flow (Console Email Driver)

1. Register a clinic in `/admin/clinics` with an owner email address.
2. Check the terminal running `npm run dev` or `npm run worker` for the **console email** containing the 7-day `/clinic/invite/<token>` link (when `SMTP_HOST` is blank).
3. Open the invite link to set the clinic owner's name and password (min 12 chars), then complete mandatory TOTP 2FA setup and save your 10 single-use recovery codes.
4. Once redirected into `/clinic/<slug>`, configure a Location, Providers, Weekly Schedule, Visit Reasons, invite team members, and manage manual appointments.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run setup` | Create `.env` if missing, boot Docker, run `prisma generate` and `db:setup` |
| `npm run db:setup` | Run `prisma migrate deploy`, initialize pg-boss schema, seed super admin + plans |
| `npm run db:seed` | Re-run clean idempotent seed (never overwrites existing passwords) |
| `npm run db:reset` | Drop, migrate and re-seed (refuses `NODE_ENV=production`; set `CONFIRM_DB_RESET=yes`) |
| `npm run dev` | Next.js development server |
| `npm run worker` | pg-boss background worker (email queue, schedules, retention purge) |
| `npm run demo:seed` | Opt-in idempotent demo data loader (requires `DEMO_DATA_ENABLED=true` and `DEMO_PASSWORD`) |
| `npm run demo:refresh` | Shift demo dates so the window stays 60 days past to 30 days upcoming |
| `npm run demo:reset -- --yes` | Delete only demo rows (`isDemo=true` and `demo_*` records); prints counts without `--yes` |
| `npm run lint` | ESLint check |
| `npm run typecheck` | TypeScript check (`tsc --noEmit`) |
| `npm run build` | Next.js production build |

## Demo data

Use a **separate demo database and deployment** for client proposals and walkthroughs. Never seed demo data into a real production database.

### Environment variables

Set these in `.env` (or in the demo deployment environment) before running demo scripts:

- `DEMO_DATA_ENABLED="true"` (default `"false"`; all demo scripts refuse to run unless `"true"`)
- `DEMO_PASSWORD` (minimum 12 characters; shared password for seeded demo users, never committed)
- `DEMO_TOTP_SECRET` (optional base32 secret shared by demo platform users; if empty, `demo:seed` generates and prints one)
- `DEMO_ALLOW_PRODUCTION="false"` (must be `"true"` AND the database name in `DIRECT_DATABASE_URL` must contain `"demo"` when `NODE_ENV=production`)
- `DEMO_ALLOW_MIXED="false"` (must be `"true"` to allow `demo:seed` if non-demo clinics already exist in the database)

### Commands

```powershell
# Seed or refresh demo data idempotently
npm run demo:seed

# Shift dates so appointments stay ~60 days behind and ~30 days ahead
npm run demo:refresh

# Preview demo row counts (dry run)
npm run demo:reset

# Delete only demo rows
npm run demo:reset -- --yes
```

### Giving a client access

1. After running `npm run demo:seed`, check `./demo-credentials.txt` (gitignored) or the terminal output for the login table (email, role, clinic, URL).
2. Share the demo password from your own `DEMO_PASSWORD` setting out-of-band.
3. For platform logins (`demo.support@demo.kivihealth.test` and `demo.billing@demo.kivihealth.test`), add the printed `otpauth://` URI to an authenticator app. Clinic demo accounts have 2FA off.
4. To demo clinic registration and onboarding, open the printed pending invite link for **Greenfield Family Clinic**.
5. All demo emails use `@demo.kivihealth.test`. The email queue and SMTP driver automatically skip any recipient ending in `.test`, `.invalid`, or `example.com` (`skipped: demo address`), so demo actions never send real emails or cause bounces.
