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

## Clinic Dashboard API Routes (`/api/clinics/:clinicId/*`)

All `/api/clinics/:clinicId/*` endpoints require `FEATURES.clinicPanel=true`, active clinic membership (verified server-side against `clinicId`) or an active Super Admin/Support Agent impersonation session. All mutating methods (`POST`, `PUT`, `PATCH`, `DELETE`) are blocked with `403` during read-only impersonation.

| Method | Path | Permission | Re-auth | Summary |
| --- | --- | --- | --- | --- |
| GET | `/api/clinics/:clinicId` | `appointments:view` | No | Clinic bundle, plan limits & feature flags |
| GET | `/api/clinics/:clinicId/overview` | `clinic:home` | No | Today/7-day counts, pending approvals, cancellations & 6-step setup checklist |
| GET, POST | `/api/clinics/:clinicId/appointments` | `appointments:view` / `appointments:manage` | No | Filtered list (date range, status, provider, location, reason, search); manual booking |
| GET | `/api/clinics/:clinicId/appointments/export` | `appointments:export` | No | CSV export of filtered appointments (with optional Hide PHI masking) |
| GET | `/api/clinics/:clinicId/appointments/:id` | `patients:view` | No | Appointment detail drawer (`phi_access` audited) |
| POST | `/api/clinics/:clinicId/appointments/:id/status` | `appointments:manage` | No | Confirm, complete, mark no-show or cancel (with reason) & email patient |
| POST | `/api/clinics/:clinicId/appointments/:id/reschedule` | `appointments:manage` | No | Transactional reschedule with advisory lock & patient email |
| POST | `/api/clinics/:clinicId/appointments/:id/notes` | `appointments:manage` | No | Append internal staff note |
| GET | `/api/clinics/:clinicId/slots` | `appointments:view` | No | Staff-override available slots for booking or rescheduling |
| GET, POST | `/api/clinics/:clinicId/patients` | `patients:view` / `patients:edit` | No | Search patient records; create patient (duplicate detection with override flag) |
| GET, PATCH, DELETE | `/api/clinics/:clinicId/patients/:id` | `patients:view` / `patients:edit` / `patients:delete` | No | Patient profile + visit history, update info, soft delete |
| GET | `/api/clinics/:clinicId/patients/export` | `patients:export` | No | CSV export of clinic patients (audited) |
| GET, POST | `/api/clinics/:clinicId/locations` | `locations:manage` | No | List or add clinic branch locations |
| PATCH, DELETE | `/api/clinics/:clinicId/locations/:id` | `locations:manage` | No | Update or remove location |
| GET, POST | `/api/clinics/:clinicId/providers` | `appointments:view` / `providers:manage` | No | List or create providers |
| PATCH, DELETE | `/api/clinics/:clinicId/providers/:id` | `providers:manage` | No | Update provider (locations, reasons, profile, photo URL) or delete |
| PUT | `/api/clinics/:clinicId/providers/reorder` | `providers:manage` | No | Persist drag-and-drop provider order |
| GET | `/api/clinics/:clinicId/schedule` | `schedule:manage` | No | Providers, multi-range weekly hours, breaks, overrides, holidays, defaults |
| PUT | `/api/clinics/:clinicId/schedule/provider` | `schedule:manage` | No | Save multi-range weekly hours per provider & location, breaks & time off |
| POST, DELETE | `/api/clinics/:clinicId/schedule/overrides` | `schedule:manage` | No | Add or delete date-specific overrides |
| POST, DELETE | `/api/clinics/:clinicId/schedule/holidays` | `schedule:manage` | No | Add or remove clinic holidays |
| PUT | `/api/clinics/:clinicId/schedule/rules` | `schedule:manage` | No | Save clinic slot interval & appointment buffer minutes |
| GET | `/api/clinics/:clinicId/schedule/preview` | `schedule:manage` | No | DST-safe live slot preview for chosen date, location, provider & reason |
| GET, POST | `/api/clinics/:clinicId/reasons` | `appointments:view` / `reasons:manage` | No | List or create visit reasons |
| PATCH, DELETE | `/api/clinics/:clinicId/reasons/:id` | `reasons:manage` | No | Update reason (including optional price) or delete |
| PUT | `/api/clinics/:clinicId/reasons/reorder` | `reasons:manage` | No | Persist drag-and-drop visit reason order |
| GET, POST | `/api/clinics/:clinicId/reasons/import-library` | `reasons:manage` | No | Browse or import visit reasons from platform `LibraryReason` |
| GET, POST, PATCH | `/api/clinics/:clinicId/insurances` | `insurances:manage` | No | Carriers & self-pay toggle |
| PATCH, DELETE | `/api/clinics/:clinicId/insurances/:id` | `insurances:manage` | No | Set network status or remove carrier |
| GET, PUT | `/api/clinics/:clinicId/widget` | `settings:manage` | No | Branding, booking rules, policy text & preview embed tag |
| GET | `/api/clinics/:clinicId/templates` | `templates:manage` | No | Clinic email templates (confirmation, pending, reschedule, cancel, reminder) |
| PATCH, POST | `/api/clinics/:clinicId/templates/:id` (+ `/reset`, `/test`) | `templates:manage` | No | Override template, reset to default, or send test email to self |
| GET | `/api/clinics/:clinicId/analytics` | `reports:view` | No | Date-filtered booking telemetry, Recharts series & CSV export |
| GET, POST | `/api/clinics/:clinicId/users` | `users:manage` | No | Clinic team members + pending invites; send 7-day invite |
| PATCH | `/api/clinics/:clinicId/users/:userId` | `users:manage` | No | Change member role or activate/deactivate (protects last active owner) |
| POST | `/api/clinics/:clinicId/users/:userId/reset-2fa` | `users:remove_owner` | Yes | Owner-only reset of team member TOTP 2FA |
| POST, DELETE | `/api/clinics/:clinicId/invites/:inviteId` | `users:manage` | No | Resend or revoke a pending clinic invitation |
| PATCH | `/api/clinics/:clinicId/profile` | `settings:manage` | No | Update clinic profile (name, contact, currency, timezone, language) |
| PATCH | `/api/clinics/:clinicId/slug` | `settings:slug` | Yes | Owner-only clinic URL slug update + `ClinicSlugHistory` redirect |
| GET | `/api/clinics/:clinicId/billing` | `billing:view` | No | Owner-only read-only view of assigned plan & platform invoices |
| GET | `/api/clinics/:clinicId/audit` | `audit:read` | No | Filterable, paginated clinic audit log & CSV export |
| POST | `/api/clinics/:clinicId/delete-request` | `settings:delete_request` | Yes | Owner-only deletion request opening a high-priority platform support ticket |
| GET, POST | `/api/clinics/:clinicId/tickets` | `support:raise` | No | Clinic support tickets (excludes internal admin notes) & raise new ticket |
| POST | `/api/clinics/:clinicId/tickets/:id/messages` | `support:raise` | No | Reply to support ticket thread |

## Public Patient Booking & Manage Routes (`/api/public/*`)

All `/api/public/*` routes run without a login session, enforce Zod validation, Postgres IP/clinic/email rate limits, and run inside `withTenant(clinicId, ...)` RLS scope once the slug or hashed token resolves. Manage links never appear in HTTP booking responses (delivered via email only).

| Method | Path | Rate Limit | Summary |
| --- | --- | --- | --- |
| GET | `/api/public/clinics/:slug` | `publicReadPerIp` | Public clinic profile, active locations/reasons/providers/insurances & live readiness status |
| GET | `/api/public/clinics/:slug/origins` | `publicReadPerIp` | Allowed frame-ancestor origins list used by middleware CSP for `/widget/:slug` |
| GET | `/api/public/clinics/:slug/availability` | `publicReadPerIp` | Day slot counts map (`reasonId`, `locationId?`, `providerId` or `any`, `from`, `days`) |
| GET | `/api/public/clinics/:slug/slots` | `publicReadPerIp` | Open time slots on one date in clinic TZ |
| POST, DELETE | `/api/public/clinics/:slug/holds` | `publicHoldPerIp` | Reserve a 5-minute slot hold (assigns provider if `any`) or release early |
| POST | `/api/public/clinics/:slug/verify/send` | 20/IP/hr, 5/email/hr, 60s wait | Email a 6-digit HMAC-hashed verification code (`booking_verification_code`) |
| POST | `/api/public/clinics/:slug/verify/confirm` | `publicHoldPerIp` | Verify 6-digit code (max 5 attempts, 10m expiry) and bind verification to session for 30m |
| POST | `/api/public/clinics/:slug/bookings` | `publicBookingPerIp` + 120/clinic/hr | Idempotent transactional booking (honeypot, verified session, hold/slot lock, consent, `.ics` + clinic alerts) |
| GET | `/api/public/manage/:token` | `manageLinkPerIp` | Manage-booking view for single active hashed `ManageToken` (valid until appointment end) |
| GET | `/api/public/manage/:token/availability` | `manageLinkPerIp` | Open days for patient reschedule (excludes current appointment) |
| GET | `/api/public/manage/:token/slots` | `manageLinkPerIp` | Open time slots for patient reschedule |
| POST | `/api/public/manage/:token/reschedule` | `manageLinkPerIp` | Reschedule within cutoff window, reissue single active token, email patient (`.ics`) & clinic |
| POST | `/api/public/manage/:token/cancel` | `manageLinkPerIp` | Cancel within cutoff window, revoke token, cancel pending reminders, email patient & clinic |
| GET | `/api/public/demo-clinics` | `publicReadPerIp` | Non-production (`NODE_ENV !== "production"`) active clinic list for `/embed-demo` |
