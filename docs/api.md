# Kivi Health API Reference

Every route handler runs through `handler()` in `src/server/http.ts`: **Origin & CSRF check -> Rate limit -> Authenticate -> Authorize (platform/clinic permission + re-auth window + feature flag) -> Validate (zod) -> Execute inside RLS scope (`withPlatform` / `withTenant`)**.

Errors use `{ error: { code, message, details? } }` (`400 validation_error | bad_request`, `401 unauthorized | session_expired`, `403 forbidden | two_factor_setup_required | reauth_required`, `404 not_found`, `409 conflict`, `429 rate_limited`).

## Auth & Account Routes

| Method | Path | Access | Summary |
| --- | --- | --- | --- |
| GET, POST | `/api/auth/:nextauth*` | Auth.js | Credentials sign-in (with TOTP/recovery check) and sign-out |
| POST | `/api/auth/2fa/setup` | Signed in (pre-2FA allowed) | Generate encrypted TOTP secret, `otpauth://` URL and SVG QR |
| POST | `/api/auth/2fa/confirm` | Signed in (pre-2FA allowed) | Verify first 6-digit TOTP code and receive 10 single-use recovery codes |
| POST | `/api/auth/2fa/recovery` | Signed in | Regenerate 10 single-use recovery codes (audited) |
| POST | `/api/auth/reauth` | Signed in | Verify password or TOTP code to open a 10-minute re-authentication window |
| POST | `/api/auth/password/forgot` | Public | Queue 1-hour single-use reset link email (no enumeration) |
| POST | `/api/auth/password/reset` | Public (rate limited) | Consume reset token, set password, revoke all sessions, queue notice |
| POST | `/api/auth/password/change` | Signed in (no impersonation) | Verify current password, update hash, revoke other sessions, send notice |
| GET, POST | `/api/auth/invite/:token` | Public (rate limited) | Inspect or accept 7-day single-use platform/clinic owner invite |
| GET | `/api/me` | Signed in | Current user, `platformRole`, `needsTwoFactorSetup`, `reauthRequired`, `impersonation`, permissions |
| GET, PATCH | `/api/account` | Signed in | Load profile, remaining recovery codes & active sessions; update display name |
| GET, DELETE | `/api/account/sessions` | Signed in | List sessions or revoke all other sessions |
| DELETE | `/api/account/sessions/:id` | Signed in | Revoke a single session by ID |

## Super Admin API Routes (`/api/admin/*`)

| Method | Path | Permission | Re-auth | Summary |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/overview` | `clinics:read` | No | Real counts, setup checklist and recent audit events |
| GET, POST | `/api/admin/clinics` | `clinics:read` / `clinics:write` | No | Paginated search/filter list; register clinic & queue owner invite |
| POST | `/api/admin/clinics/import` | `clinics:write` | No | CSV validation dry-run preview (`mode: "preview"`) and confirmed import (`mode: "commit"`) |
| GET, PATCH, POST | `/api/admin/clinics/:id` | `clinics:read` / `clinics:write` | No | Clinic detail; edit/suspend/reactivate/group/plan; send/resend/revoke owner invite |
| POST | `/api/admin/clinics/:id/delete` | `clinics:delete` | Yes | Soft delete clinic (30-day purge window) |
| POST | `/api/admin/clinics/:id/restore` | `clinics:delete` | Yes | Restore soft-deleted clinic |
| POST | `/api/admin/clinics/:id/clone` | `clinics:write` | No | Clone branding, hours, settings and flow from another clinic |
| GET, POST | `/api/admin/groups` | `clinics:read` / `groups:write` | No | List or create clinic chains |
| PATCH, DELETE | `/api/admin/groups/:id` | `groups:write` | No | Edit group details / clinics or delete group |
| GET, POST | `/api/admin/plans` | `clinics:read` / `billing:write` | POST: Yes | List or create subscription plans |
| PATCH | `/api/admin/plans/:id` | `billing:write` | Yes | Edit plan pricing, quotas and status |
| GET, POST | `/api/admin/invoices` | `billing:read` / `billing:write` | POST: Yes | Filter billing records (`overdue`, CSV export) or record manual invoice |
| PATCH | `/api/admin/invoices/:id` | `billing:write` | Yes | Mark paid, void, set due date or notes |
| GET, PATCH | `/api/admin/flags` | `clinics:read` / `flags:write` | No | Feature flag catalog, platform defaults and per-clinic overrides |
| GET, POST | `/api/admin/users` | `users:read` / `users:write` | No | Platform users, pending invites, RBAC matrix; invite platform user |
| PATCH | `/api/admin/users/:id` | `users:write` | Yes | Change role/active/name (blocks self-change and last active `super_admin`) |
| POST | `/api/admin/users/:id/unlock` | `users:write` | No | Clear temporary brute-force lockout |
| POST | `/api/admin/users/:id/reset-2fa` | `users:write` | Yes | Clear TOTP & recovery codes, force 2FA setup on next sign-in |
| POST | `/api/admin/users/:id/reset-password` | `users:write` | No | Email 1-hour password reset link |
| POST, DELETE | `/api/admin/invites/:id` | `users:write` | No | Resend or revoke a pending invite |
| GET, POST | `/api/admin/libraries/reasons` | `libraries:write` | No | Global visit reason library CRUD & CSV import/export |
| PATCH, DELETE | `/api/admin/libraries/reasons/:id` | `libraries:write` | No | Edit, archive or delete library visit reason |
| GET, POST | `/api/admin/libraries/carriers` | `libraries:write` | No | Global insurance carrier library CRUD & CSV import/export |
| PATCH, DELETE | `/api/admin/libraries/carriers/:id` | `libraries:write` | No | Edit, archive or delete library insurance carrier |
| GET, POST | `/api/admin/libraries/templates` | `libraries:write` | No | Global email template library CRUD & CSV import/export |
| PATCH, DELETE | `/api/admin/libraries/templates/:id` | `libraries:write` | No | Edit, archive or delete library template |
| GET, PATCH | `/api/admin/messaging` | `messaging:write` | No | SMTP status, editable email templates and delivery log |
| GET | `/api/admin/messages` | `messaging:write` | No | Filterable email delivery log |
| POST | `/api/admin/messages/:id/retry` | `messaging:write` | No | Re-queue a failed email through pg-boss |
| GET, POST | `/api/admin/tickets` | `support:read` / `support:write` | No | Filter support tickets; open ticket on behalf of clinic |
| PATCH | `/api/admin/tickets/:id` | `support:write` | No | Update ticket status, priority or assignee |
| POST | `/api/admin/tickets/:id/messages` | `support:write` | No | Add internal note or send email reply via SMTP/console |
| GET | `/api/admin/analytics` | `analytics:read` | No | Real DB growth & email telemetry with date range and CSV export |
| GET, POST, DELETE | `/api/admin/impersonation` | `impersonate:use` | No | Check state; start (blocked while `FEATURES.clinicPanel=false`) or end session |
| GET | `/api/admin/audit` | `audit:read` | No | Search/filter append-only audit log with `before`/`after` JSON & CSV export |
| GET | `/api/admin/system` | `system:read` | No | SMTP health, `pgboss.job` counts, job runs, retention status, version & env |
| GET, PATCH | `/api/admin/settings` | `system:read` / `system:write` | PATCH: Yes | Read or update platform settings (name, support email, timezone, idle timeout) |
| POST | `/api/admin/system/test-email` | `system:write` | No | Enqueue a diagnostic email via pg-boss |

## Feature-Gated Routes (404 Until Next Phases)

`/api/clinics/*` routes require `FEATURES.clinicPanel` (and `/api/public/*` routes require `FEATURES.patientWidget`) in `src/lib/features.ts`; both remain disabled (`false`) and return HTTP 404 in this phase.
