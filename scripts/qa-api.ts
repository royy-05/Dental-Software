/**
 * End-to-end HTTP API QA suite covering Flows A-E against a running dev + worker server.
 * Run with: npm run qa:api (or pass --keep to keep QA data for browser inspection).
 */
import assert from "node:assert/strict";
import { Pool } from "pg";
import { addDays, format } from "date-fns";
import { totp } from "../src/server/auth/totp";
import { hashPassword } from "../src/server/auth/password";

const BASE = (process.env.APP_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const KEEP = process.argv.includes("--keep");

{
  const host = new URL(BASE).hostname;
  const isLocal = host === "localhost" || host === "127.0.0.1" || host === "::1";
  if (process.env.NODE_ENV === "production" || process.env.DEMO_MODE === "false" || !isLocal) {
    console.error("Refusing to run scripts/qa-api.ts in production or against a non-local APP_BASE_URL.");
    process.exit(1);
  }
}
const ADMIN_EMAIL = process.env.SUPER_ADMIN_EMAIL!;
const ADMIN_PASS = process.env.SUPER_ADMIN_PASSWORD!;
const QA_PASS = "Qa-Passw0rd-2026!";

const dbUrl = (process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL)?.replace("://localhost:", "://127.0.0.1:").replace("@localhost:", "@127.0.0.1:");
const pool = new Pool({ connectionString: dbUrl, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 15_000 });
pool.on("error", () => undefined);

function extractLinkToken(text: string, prefix: string): string {
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const m = text.match(new RegExp(`${escaped}/([A-Za-z0-9_.-]{20,})`));
  if (!m) throw new Error(`Could not find token after ${prefix} in email:\n${text}`);
  return m[1].replace(/\.+$/, "");
}

function extractSixDigitCode(text: string): string {
  const m = text.match(/\b(\d{6})\b/);
  if (!m) throw new Error(`Could not find 6-digit code in email:\n${text}`);
  return m[1];
}

async function waitForEmailLog(to: string, templateKey?: string, afterIso?: string): Promise<{ id: string; subject: string; text_body: string; status: string }> {
  const since = afterIso ? new Date(afterIso) : new Date(Date.now() - 60_000);
  for (let i = 0; i < 60; i++) {
    const res = await pool.query(
      `SELECT id, subject, text_body, status FROM email_logs WHERE lower("to") = lower($1) ${templateKey ? `AND template_key = $3` : ""} AND created_at >= $2 ORDER BY created_at DESC LIMIT 1`,
      templateKey ? [to, since, templateKey] : [to, since],
    );
    if (res.rows[0]) return res.rows[0];
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for email_logs row to=${to} key=${templateKey ?? "*"}`);
}

async function waitForMessageLog(
  clinicId: string,
  to: string,
  event?: string,
  afterIso?: string,
  requireSent = false,
): Promise<{ id: string; subject: string; body: string; status: string }> {
  const since = afterIso ? new Date(afterIso) : new Date(Date.now() - 60_000);
  for (let i = 0; i < 60; i++) {
    const res = await pool.query(
      `SELECT id, subject, body, status FROM message_logs WHERE clinic_id = $1 AND lower("to") = lower($2) ${event ? `AND event = $4` : ""} ${requireSent ? `AND status = 'sent'` : ""} AND created_at >= $3 ORDER BY created_at DESC LIMIT 1`,
      event ? [clinicId, to, since, event] : [clinicId, to, since],
    );
    if (res.rows[0]) return res.rows[0];
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for message_logs row clinic=${clinicId} to=${to} event=${event ?? "*"}`);
}

class HttpSession {
  cookies = new Map<string, string>();

  private absorbCookies(headers: Headers) {
    const setCookies = headers.getSetCookie ? headers.getSetCookie() : [];
    for (const raw of setCookies) {
      const part = raw.split(";")[0];
      const eq = part.indexOf("=");
      if (eq > 0) {
        const name = part.slice(0, eq).trim();
        const val = part.slice(eq + 1).trim();
        if (val === "" || raw.toLowerCase().includes("max-age=0")) this.cookies.delete(name);
        else this.cookies.set(name, val);
      }
    }
  }

  private cookieHeader(): string {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  async raw(path: string, init: RequestInit = {}): Promise<{ status: number; headers: Headers; text: string; json: any }> {
    const h = new Headers(init.headers);
    if (!h.has("origin") && init.method && init.method !== "GET") h.set("origin", BASE);
    const ch = this.cookieHeader();
    if (ch) h.set("cookie", ch);
    const res = await fetch(`${BASE}${path}`, { ...init, headers: h, redirect: "manual" });
    this.absorbCookies(res.headers);
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: res.status, headers: res.headers, text, json };
  }

  async json<T = any>(path: string, method: string, body?: unknown, expectedStatus: number | number[] = 200): Promise<T> {
    const res = await this.raw(path, {
      method,
      headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const allowed = Array.isArray(expectedStatus) ? expectedStatus : [expectedStatus];
    assert.ok(
      allowed.includes(res.status),
      `${method} ${path} expected ${allowed.join("/")}, got ${res.status}: ${res.text.slice(0, 400)}`,
    );
    return res.json as T;
  }

  async login(email: string, password: string, portal: "admin" | "clinic", totpOrRecovery?: string, isLiteralCode = false): Promise<string> {
    const csrf = await this.json<{ csrfToken: string }>("/api/auth/csrf", "GET");
    const code = totpOrRecovery ? (isLiteralCode ? totpOrRecovery : totp(totpOrRecovery)) : undefined;
    const form = new URLSearchParams({
      csrfToken: csrf.csrfToken,
      email,
      password,
      portal,
      callbackUrl: `${BASE}/${portal}`,
      ...(code ? { code } : {}),
    });
    const first = await this.raw("/api/auth/callback/credentials", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "x-auth-return-redirect": "1" },
      body: form.toString(),
    });
    const loc = first.headers.get("location") ?? first.json?.url ?? "";
    if (loc.includes("code=2fa_required") && !totpOrRecovery) {
      throw new Error(`2FA required for ${email} but no secret provided`);
    }
    if (loc.includes("error=")) {
      throw new Error(`Login failed for ${email}: ${loc}`);
    }

    const me = await this.json<any>("/api/me", "GET");
    if (me.needsTwoFactorSetup) {
      const setup = await this.json<{ secret: string; otpauthUrl: string; qrSvg: string }>("/api/auth/2fa/setup", "POST");
      assert.ok(setup.secret && setup.otpauthUrl.startsWith("otpauth://totp/"));
      assert.ok(setup.qrSvg.startsWith("<svg") && (setup.qrSvg.match(/<rect /g)?.length ?? 0) > 200, "QR SVG must contain valid modules");
      let confirmRes = await this.raw("/api/auth/2fa/confirm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: totp(setup.secret) }),
      });
      if (confirmRes.status === 400) {
        // Retry once in case Next.js dev cold-compile crossed the TOTP window
        confirmRes = await this.raw("/api/auth/2fa/confirm", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ code: totp(setup.secret) }),
        });
      }
      assert.equal(confirmRes.status, 200, `POST /api/auth/2fa/confirm expected 200, got ${confirmRes.status}: ${confirmRes.text}`);
      const confirm = confirmRes.json as { ok: boolean; recoveryCodes: string[] };
      assert.equal(confirm.recoveryCodes.length, 10, "Must return 10 recovery codes");
      return setup.secret;
    }
    return totpOrRecovery ?? "";
  }
}

export async function cleanupQaData() {
  const clinicFilter = `SELECT id FROM clinics WHERE slug LIKE 'qa-%'`;
  const qaUserFilter = `SELECT id FROM users WHERE email LIKE 'qa-%'`;
  const statements: [string, unknown[]?][] = [
    [`DELETE FROM widget_events WHERE clinic_id IN (${clinicFilter})`],
    [`DELETE FROM widget_sessions WHERE clinic_id IN (${clinicFilter})`],
    [`DELETE FROM message_logs WHERE clinic_id IN (${clinicFilter})`],
    [`DELETE FROM appointments WHERE clinic_id IN (${clinicFilter})`],
    [`DELETE FROM slot_holds WHERE clinic_id IN (${clinicFilter})`],
    [`DELETE FROM email_verifications WHERE clinic_id IN (${clinicFilter})`],
    [`DELETE FROM patients WHERE clinic_id IN (${clinicFilter})`],
    [`DELETE FROM tickets WHERE clinic_id IN (${clinicFilter})`],
    [`DELETE FROM invoices WHERE clinic_id IN (${clinicFilter})`],
    [`DELETE FROM clinic_slug_history WHERE clinic_id IN (${clinicFilter}) OR old_slug LIKE 'qa-%'`],
    [`DELETE FROM clinic_groups WHERE name LIKE 'QA %'`],
    [`DELETE FROM library_reasons WHERE name LIKE 'QA %'`],
    [`DELETE FROM insurance_carriers WHERE name LIKE 'QA %'`],
    [`DELETE FROM message_templates WHERE name LIKE 'QA %' OR event LIKE 'qa_%' OR clinic_id IN (${clinicFilter})`],
    [`DELETE FROM clinics WHERE slug LIKE 'qa-%'`],
    [`DELETE FROM invites WHERE email LIKE 'qa-%'`],
    [`DELETE FROM email_logs WHERE lower("to") LIKE 'qa-%' OR lower("to") = lower($1)`, [ADMIN_EMAIL]],
    [`DELETE FROM auth_tokens WHERE user_id IN (${qaUserFilter})`],
    [`DELETE FROM auth_sessions WHERE user_id IN (${qaUserFilter})`],
    [`DELETE FROM recovery_codes WHERE user_id IN (${qaUserFilter})`],
    [`DELETE FROM memberships WHERE user_id IN (${qaUserFilter})`],
    [`DELETE FROM users WHERE email LIKE 'qa-%'`],
    [`DELETE FROM rate_limits`],
    [`DELETE FROM login_attempts`],
  ];
  for (const [sql, params] of statements) {
    await pool.query(sql, params);
  }
}

async function waitForServer() {
  for (let i = 0; i < 240; i++) {
    try {
      const r = await fetch(`${BASE}/robots.txt`);
      if (r.status > 0) return;
    } catch {
      // Wait for Next.js dev server startup
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Timed out waiting for ${BASE}`);
}

async function run() {
  console.log("==> Waiting for dev server...");
  await waitForServer();
  console.log("==> Cleaning prior QA artifacts...");
  await cleanupQaData();

  const adminHash = await hashPassword(ADMIN_PASS);
  await pool.query(
    `UPDATE users SET password_hash=$2, two_factor=false, totp_secret_enc=NULL, failed_logins=0, locked_until=NULL WHERE lower(email)=lower($1)`,
    [ADMIN_EMAIL, adminHash],
  );
  await pool.query(`DELETE FROM recovery_codes WHERE user_id IN (SELECT id FROM users WHERE lower(email)=lower($1))`, [ADMIN_EMAIL]);

  // ---------- FLOW A: Landing & Public SEO ----------
  console.log("==> Flow A: Landing page, privacy, terms, robots, sitemap");
  const anon = new HttpSession();
  const home = await anon.raw("/");
  assert.equal(home.status, 200, "GET / failed");
  assert.ok(home.text.includes("/clinic/login") && home.text.includes("/admin/login"), "Landing page must link to clinic & admin login");
  assert.ok(home.text.includes("mailto:"), "Landing page must include demo mailto link");
  for (const path of ["/privacy", "/terms"]) {
    const r = await anon.raw(path);
    assert.equal(r.status, 200, `GET ${path} failed (${r.status})`);
  }
  const robots = await anon.raw("/robots.txt");
  assert.equal(robots.status, 200);
  assert.ok(robots.text.includes("Disallow: /admin") && robots.text.includes("Disallow: /clinic"), "robots.txt must disallow /admin & /clinic");
  const sitemap = await anon.raw("/sitemap.xml");
  assert.equal(sitemap.status, 200);
  assert.ok(sitemap.text.includes("<urlset"), "sitemap.xml must render XML urlset");

  // ---------- FLOW B: Super Admin ----------
  console.log("==> Flow B: Super Admin login + 2FA + recovery + account + all 13 admin tabs");
  const admin = new HttpSession();
  const adminSecret = await admin.login(ADMIN_EMAIL, ADMIN_PASS, "admin");
  assert.ok(adminSecret, "Admin TOTP secret enrolled");

  const admin2 = new HttpSession();
  await admin2.login(ADMIN_EMAIL, ADMIN_PASS, "admin", adminSecret);

  const account = await admin2.json<any>("/api/account", "GET");
  assert.equal(account.user.email.toLowerCase(), ADMIN_EMAIL.toLowerCase());
  assert.equal(account.recoveryCodesRemaining, 10);
  assert.ok(Array.isArray(account.sessions) && account.sessions.length >= 2);
  const nonCurrentSession = account.sessions.find((s: any) => !s.current);
  assert.ok(nonCurrentSession, "Expected non-current session to test revocation");
  await admin2.json(`/api/account/sessions/${nonCurrentSession.id}`, "DELETE");

  // Regenerate recovery codes (requires reauth), then test logging in with one recovery code
  await admin2.json("/api/auth/reauth", "POST", { password: ADMIN_PASS });
  const regen = await admin2.json<{ recoveryCodes: string[] }>("/api/auth/2fa/recovery", "POST");
  assert.equal(regen.recoveryCodes.length, 10);

  const adminRecovery = new HttpSession();
  await adminRecovery.login(ADMIN_EMAIL, ADMIN_PASS, "admin", regen.recoveryCodes[0], true);
  const accountAfterRecovery = await adminRecovery.json<any>("/api/account", "GET");
  assert.equal(accountAfterRecovery.recoveryCodesRemaining, 9, "Using 1 recovery code must decrement remaining to 9");

  // Overview
  const overview = await admin2.json<any>("/api/admin/overview", "GET");
  assert.ok(overview.clinicsByStatus && typeof overview.clinicsByStatus.total === "number");
  assert.ok(typeof overview.openTickets === "number");
  assert.ok(typeof overview.platformUsers === "number");
  assert.ok(overview.setupChecklist && overview.setupChecklist.twoFactorEnabled === true);

  // Clinics: register QA Test Clinic
  const inviteAt = new Date().toISOString();
  const createdClinic = await admin2.json<any>("/api/admin/clinics", "POST", {
    name: "QA Test Clinic",
    slug: "qa-test-clinic",
    specialty: "dental",
    country: "India",
    timeZone: "Asia/Kolkata",
    currency: "INR",
    phone: "+919876543210",
    email: "qa-clinic-contact@example.com",
    address: "100 MG Road, Kochi",
    planId: "growth",
    ownerName: "Dr. QA Owner",
    ownerEmail: "qa-owner@example.com",
  }, [200, 201]);
  const clinicId = createdClinic.id;
  assert.equal(createdClinic.slug, "qa-test-clinic");

  const clinicsList = await admin2.json<{ items: any[]; total: number }>("/api/admin/clinics?q=qa-test-clinic", "GET");
  assert.ok(clinicsList.items.some((c) => c.id === clinicId && c.planName));
  const clinicDetail = await admin2.json<any>(`/api/admin/clinics/${clinicId}`, "GET");
  assert.equal(clinicDetail.clinic.id, clinicId);
  assert.ok(clinicDetail.plan && clinicDetail.features);

  // Edit clinic details & assign plan & restore plan
  await admin2.json(`/api/admin/clinics/${clinicId}`, "PATCH", { description: "QA dental practice in Kochi", planId: "scale" });
  const clinicDetailAfterPlan = await admin2.json<any>(`/api/admin/clinics/${clinicId}`, "GET");
  assert.equal(clinicDetailAfterPlan.clinic.planId, "scale");
  await admin2.json(`/api/admin/clinics/${clinicId}`, "PATCH", { planId: "growth" });

  // CSV preview (2 rows: 1 valid, 1 invalid)
  const preview = await admin2.json<any>("/api/admin/clinics/import", "POST", {
    mode: "preview",
    rows: [
      { name: "QA Valid Row", slug: "qa-valid-row", specialty: "dental", country: "India", timeZone: "Asia/Kolkata", currency: "INR", phone: "+919999999999", address: "Kochi", planId: "starter", ownerName: "Valid Owner", ownerEmail: "qa-valid-row@example.com" },
      { name: "", slug: "admin", specialty: "dental", ownerName: "Bad", ownerEmail: "not-an-email" },
    ],
  });
  assert.equal(preview.validCount, 1);
  assert.equal(preview.errorCount, 1);

  // Clone clinic + delete & restore on temp clone
  const cloneTarget = await admin2.json<any>("/api/admin/clinics", "POST", {
    name: "QA Clone Target",
    slug: "qa-clone-target",
    specialty: "dental",
    country: "India",
    timeZone: "Asia/Kolkata",
    currency: "INR",
    phone: "+919876543211",
    email: "qa-clone@example.com",
    address: "Kochi",
    planId: "starter",
    ownerName: "Clone Owner",
    ownerEmail: "qa-clone-owner@example.com",
  }, [200, 201]);
  await admin2.json(`/api/admin/clinics/${cloneTarget.id}/clone`, "POST", { sourceClinicId: clinicId });
  await admin2.json("/api/auth/reauth", "POST", { password: ADMIN_PASS });
  await admin2.json(`/api/admin/clinics/${cloneTarget.id}/delete`, "POST", { reason: "QA test" });
  await admin2.json(`/api/admin/clinics/${cloneTarget.id}/restore`, "POST");

  // Suspend then reactivate QA Test Clinic
  await admin2.json(`/api/admin/clinics/${clinicId}`, "PATCH", { status: "suspended" });
  await admin2.json(`/api/admin/clinics/${clinicId}`, "PATCH", { status: "active" });

  // Groups
  const grp = await admin2.json<any>("/api/admin/groups", "POST", { name: "QA Dental Group", clinicIds: [clinicId] }, [200, 201]);
  assert.ok(grp.id);
  const grpList = await admin2.json<any[]>("/api/admin/groups", "GET");
  assert.ok(grpList.some((g) => g.id === grp.id && Array.isArray(g.users)));

  // Plans & Billing
  const plans = await admin2.json<any[]>("/api/admin/plans", "GET");
  assert.ok(plans.length >= 3);
  await admin2.json("/api/auth/reauth", "POST", { password: ADMIN_PASS });
  const inv = await admin2.json<any>("/api/admin/invoices", "POST", { clinicId, amount: 4999, currency: "INR", notes: "QA test invoice" }, [200, 201]);
  await admin2.json(`/api/admin/invoices/${inv.id}`, "PATCH", { status: "paid" });
  const invList = await admin2.json<{ items: any[]; total: number }>("/api/admin/invoices", "GET");
  assert.ok(invList.items.some((i) => i.id === inv.id && i.status === "paid"));
  const invCsv = await admin2.raw("/api/admin/invoices?format=csv");
  assert.equal(invCsv.status, 200);
  assert.ok(invCsv.text.includes("Invoice Number"));

  // Feature flags (read + clinic override + clear override)
  const flags = await admin2.json<{ flags: any[]; clinics: any[] }>("/api/admin/flags", "GET");
  assert.ok(Array.isArray(flags.flags) && flags.flags.length > 0);
  await admin2.json("/api/admin/flags", "PATCH", { scope: "clinic", clinicId, key: flags.flags[0].key, enabled: true });
  await admin2.json("/api/admin/flags", "PATCH", { scope: "clinic", clinicId, key: flags.flags[0].key, enabled: null });

  // Platform users: invite support_agent qa-agent@example.com + role change + last super admin guard
  const agentInvAt = new Date().toISOString();
  await admin2.json("/api/admin/users", "POST", { name: "QA Support Agent", email: "qa-agent@example.com", role: "support_agent" }, [200, 201]);
  const agentEmail = await waitForEmailLog("qa-agent@example.com", "platform_invite", agentInvAt);
  const agentToken = extractLinkToken(agentEmail.text_body, "/admin/invite");
  await anon.json(`/api/auth/invite/${agentToken}`, "POST", { name: "QA Support Agent", password: QA_PASS });
  const agentSess = new HttpSession();
  const agentSecret = await agentSess.login("qa-agent@example.com", QA_PASS, "admin");
  await agentSess.json("/api/admin/clinics", "GET", undefined, 200);
  await agentSess.json("/api/admin/tickets", "GET", undefined, 200);
  await agentSess.json("/api/admin/users", "POST", { name: "No", email: "qa-no@example.com", role: "support_agent" }, 403);
  await agentSess.json("/api/admin/plans", "POST", { name: "Forbidden", priceMonthly: 10 }, 403);

  const usersResp = await admin2.json<any>("/api/admin/users", "GET");
  assert.ok(Array.isArray(usersResp.users) && Array.isArray(usersResp.invites) && usersResp.matrix?.roles);
  const superAdminRow = usersResp.users.find((u: any) => u.email.toLowerCase() === ADMIN_EMAIL.toLowerCase());
  const agentRow = usersResp.users.find((u: any) => u.email.toLowerCase() === "qa-agent@example.com");
  assert.ok(superAdminRow && agentRow);
  await admin2.json("/api/auth/reauth", "POST", { password: ADMIN_PASS });
  await admin2.json(`/api/admin/users/${superAdminRow.id}`, "PATCH", { platformRole: "support_agent" }, 400);
  await admin2.json(`/api/admin/users/${agentRow.id}`, "PATCH", { platformRole: "billing_admin" });
  await admin2.json(`/api/admin/users/${agentRow.id}`, "PATCH", { platformRole: "support_agent" });

  // Forgot & reset + change password round-trip on QA support agent
  const forgotAt = new Date().toISOString();
  await anon.json("/api/auth/password/forgot", "POST", { email: "qa-agent@example.com" });
  const resetEmail = await waitForEmailLog("qa-agent@example.com", "password_reset", forgotAt);
  const resetToken = extractLinkToken(resetEmail.text_body, "/reset-password");
  const tempPass = "Temp-Qa-Reset-2026!";
  await anon.json("/api/auth/password/reset", "POST", { token: resetToken, password: tempPass });
  const agentResetSess = new HttpSession();
  await agentResetSess.login("qa-agent@example.com", tempPass, "admin", agentSecret);
  await agentResetSess.json("/api/auth/password/change", "POST", { current: tempPass, next: QA_PASS });

  // Libraries (reasons, carriers, templates) + CSV export + CSV import
  const libsReasons = await admin2.json<{ items: any[] }>("/api/admin/libraries/reasons", "GET");
  const libsCarriers = await admin2.json<{ items: any[] }>("/api/admin/libraries/carriers", "GET");
  const libsTemplates = await admin2.json<{ items: any[] }>("/api/admin/libraries/templates", "GET");
  assert.ok(Array.isArray(libsReasons.items) && Array.isArray(libsCarriers.items) && Array.isArray(libsTemplates.items));
  const libReason = await admin2.json<any>("/api/admin/libraries/reasons", "POST", { mode: "single", name: "QA Library Checkup", description: "QA", category: "dental", duration: 30, patientType: "both", specialty: "dental" }, [200, 201]);
  const libCarrier = await admin2.json<any>("/api/admin/libraries/carriers", "POST", { mode: "single", name: "QA Insurance Co", category: "general" }, [200, 201]);
  await admin2.json("/api/admin/libraries/templates", "POST", { mode: "single", name: "QA Welcome", event: "qa_welcome", category: "general", subject: "QA Confirmed", body: "Hello {{patient_name}}" }, [200, 201]);
  await admin2.json("/api/admin/libraries/reasons", "POST", { mode: "import", csv: "name,description,category,duration,patientType,specialty,archived\nQA CSV Reason,Imported,dental,20,both,dental,false" });
  await admin2.json("/api/admin/libraries/carriers", "POST", { mode: "import", csv: "name,category,archived\nQA CSV Carrier,dental,false" });
  for (const kind of ["reasons", "carriers", "templates"]) {
    const csvRes = await admin2.raw(`/api/admin/libraries/${kind}?format=csv`);
    assert.equal(csvRes.status, 200, `Library ${kind} CSV export failed`);
  }
  assert.ok(libReason.id && libCarrier.id);

  // Messaging + Analytics + Audit (filters + before/after + CSV) + System (test email + settings save)
  const msgData = await admin2.json<any>("/api/admin/messaging", "GET");
  assert.ok(msgData.smtp && Array.isArray(msgData.logs.items));
  const analyticsData = await admin2.json<any>("/api/admin/analytics", "GET");
  assert.ok(analyticsData.summary && Array.isArray(analyticsData.series));
  const auditFiltered = await admin2.json<{ items: any[]; total: number }>("/api/admin/audit?category=clinic&q=QA", "GET");
  assert.ok(auditFiltered.items.length > 0 && auditFiltered.items.some((e) => e.before || e.after), "Expected audit entries with diff data");
  const auditCsv = await admin2.raw("/api/admin/audit?format=csv");
  assert.equal(auditCsv.status, 200);

  const testMailAt = new Date().toISOString();
  await admin2.json("/api/admin/system/test-email", "POST", { to: ADMIN_EMAIL });
  await waitForEmailLog(ADMIN_EMAIL, "test_email", testMailAt);
  const sysData = await admin2.json<any>("/api/admin/system", "GET");
  assert.ok(sysData.smtp && sysData.queue && Array.isArray(sysData.jobs));
  await admin2.json("/api/auth/reauth", "POST", { password: ADMIN_PASS });
  await admin2.json("/api/admin/settings", "PATCH", { supportEmail: "support@kivihealth.example.com" });

  // Impersonation: start, verify read works + mutation 403, exit
  const imp = await admin2.json<any>("/api/admin/impersonation", "POST", { clinicId, reason: "QA verification pass" });
  assert.ok(imp.active?.clinicId === clinicId || imp.ok);
  await admin2.json(`/api/clinics/${clinicId}/overview`, "GET", undefined, 200);
  await admin2.json(`/api/clinics/${clinicId}/locations`, "POST", { name: "Blocked", timeZone: "Asia/Kolkata" }, 403);
  await admin2.json("/api/admin/impersonation", "DELETE");

  // ---------- FLOW C: Clinic Dashboard ----------
  console.log("==> Flow C: Clinic owner invite, 2FA, login, all tabs, front-desk RBAC");
  const ownerEmail = await waitForEmailLog("qa-owner@example.com", "clinic_owner_invite", inviteAt);
  const ownerToken = extractLinkToken(ownerEmail.text_body, "/clinic/invite");
  await anon.json(`/api/auth/invite/${ownerToken}`, "POST", { name: "Dr. QA Owner", password: QA_PASS });
  const owner = new HttpSession();
  const ownerSecret = await owner.login("qa-owner@example.com", QA_PASS, "clinic");
  const ownerAccount = await owner.json<any>("/api/account", "GET");
  assert.equal(ownerAccount.user.email, "qa-owner@example.com");

  const cOverview0 = await owner.json<any>(`/api/clinics/${clinicId}/overview`, "GET");
  assert.equal(cOverview0.completedSteps, 0);

  // Location create & edit
  const loc = await owner.json<any>(`/api/clinics/${clinicId}/locations`, "POST", {
    name: "Kochi Main Branch",
    address: "100 MG Road",
    city: "Kochi",
    country: "India",
    phone: "+919876543210",
    email: "qa-clinic-contact@example.com",
    timeZone: "Asia/Kolkata",
    active: true,
  }, [200, 201]);
  await owner.json(`/api/clinics/${clinicId}/locations/${loc.id}`, "PATCH", { city: "Ernakulam" });

  // Providers (2 providers for "Any available" vs specific provider tests)
  const prov = await owner.json<any>(`/api/clinics/${clinicId}/providers`, "POST", {
    displayName: "Dr. QA Dentist",
    title: "MDS",
    specialty: "General Dentistry",
    role: "Doctor",
    bio: "Experienced QA clinician",
    languages: ["English", "Malayalam"],
    locationIds: [loc.id],
    active: true,
    showOnline: true,
  }, [200, 201]);
  await owner.json(`/api/clinics/${clinicId}/providers/${prov.id}`, "PATCH", { bio: "Senior QA dental specialist in Kochi" });
  const prov2 = await owner.json<any>(`/api/clinics/${clinicId}/providers`, "POST", {
    displayName: "Dr. QA Orthodontist",
    title: "MDS",
    specialty: "Orthodontics",
    role: "Doctor",
    bio: "Braces and aligner specialist",
    languages: ["English", "Hindi"],
    locationIds: [loc.id],
    active: true,
    showOnline: true,
  }, [200, 201]);

  // Working hours (all 7 days 09:00-18:00), time off (far future so upcoming days stay open), override, holiday, blockout & slot preview
  const farTimeOffDay = format(addDays(new Date(), 45), "yyyy-MM-dd");
  await owner.json(`/api/clinics/${clinicId}/schedule/provider`, "PUT", {
    providerId: prov.id,
    locationId: loc.id,
    ranges: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: "09:00", end: "18:00" })),
    timeOff: [{ start: farTimeOffDay, end: farTimeOffDay, reason: "QA leave" }],
  });
  await owner.json(`/api/clinics/${clinicId}/schedule/provider`, "PUT", {
    providerId: prov2.id,
    locationId: loc.id,
    ranges: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: "09:00", end: "18:00" })),
  });
  const tomorrowKey = format(addDays(new Date(), 1), "yyyy-MM-dd");
  await owner.json(`/api/clinics/${clinicId}/schedule/overrides`, "POST", {
    date: tomorrowKey,
    providerId: prov.id,
    locationId: loc.id,
    closed: false,
    ranges: [{ start: "09:00", end: "18:00" }],
    note: "QA open",
  }, [200, 201]);
  const hol = await owner.json<any>(`/api/clinics/${clinicId}/schedule/holidays`, "POST", { date: format(addDays(new Date(), 40), "yyyy-MM-dd"), name: "QA Holiday" }, [200, 201]);
  await owner.json(`/api/clinics/${clinicId}/schedule/holidays/${hol.id}`, "DELETE");

  // Visit reason + library import
  const reason = await owner.json<any>(`/api/clinics/${clinicId}/reasons`, "POST", {
    name: "QA Dental Checkup",
    description: "Comprehensive checkup and consultation",
    duration: 30,
    patientType: "both",
    providerIds: [prov.id, prov2.id],
    price: 500,
    visibility: "online",
    active: true,
  }, [200, 201]);
  await owner.json(`/api/clinics/${clinicId}/reasons/import-library`, "POST", { libraryReasonIds: [libReason.id] });

  const previewSlots = await owner.json<any>(`/api/clinics/${clinicId}/schedule/preview?date=${tomorrowKey}&reasonId=${reason.id}&providerId=${prov.id}&locationId=${loc.id}`, "GET");
  assert.ok(previewSlots.slots.length > 0, "Expected preview slots tomorrow");

  // Insurances
  await owner.json(`/api/clinics/${clinicId}/insurances`, "POST", { carrierIds: [libCarrier.id], customNames: ["QA Custom Plan"] });
  await owner.json(`/api/clinics/${clinicId}/insurances`, "PATCH", { selfPayAccepted: true });

  // Enable widget & booking page & verify WidgetResponse shape
  await owner.json(`/api/clinics/${clinicId}/widget`, "PUT", {
    primaryColor: "#0D4F4B",
    logoUrl: "",
    welcomeText: "Welcome to QA Test Clinic",
    aboutText: "Modern dental clinic in Kochi.",
    minNoticeHours: 0,
    bookingWindowDays: 60,
    autoConfirm: true,
    allowNewPatients: true,
    requireInsurance: false,
    policyText: "Please arrive 10 minutes early.",
    cutoffHours: 2,
    bookingPageEnabled: true,
    widgetEnabled: true,
    showPrices: true,
    showBios: true,
    allowedOrigins: ["http://localhost:3000", "http://127.0.0.1:3000"],
  });
  const widgetCfg = await owner.json<any>(`/api/clinics/${clinicId}/widget`, "GET");
  assert.equal(widgetCfg.widgetLive, true);
  assert.equal(widgetCfg.bookingPageLive, true);

  // Templates (list, edit, test send, reset)
  const templates = await owner.json<any[]>(`/api/clinics/${clinicId}/templates`, "GET");
  assert.ok(templates.length > 0);
  const editedTpl = await owner.json<any>(`/api/clinics/${clinicId}/templates/${templates[0].id}`, "PATCH", { subject: "QA Custom Subject {{clinic_name}}" });
  assert.equal(editedTpl.subject, "QA Custom Subject {{clinic_name}}");
  await owner.json(`/api/clinics/${clinicId}/templates/${editedTpl.id}/test`, "POST");
  await owner.json(`/api/clinics/${clinicId}/templates/${editedTpl.id}/reset`, "POST");

  // Invite front desk & check RBAC + last owner guard
  const fdInvAt = new Date().toISOString();
  await owner.json(`/api/clinics/${clinicId}/users`, "POST", { name: "QA Front Desk", email: "qa-frontdesk@example.com", role: "front_desk" }, [200, 201]);
  const fdEmail = await waitForEmailLog("qa-frontdesk@example.com", "clinic_staff_invite", fdInvAt);
  const fdToken = extractLinkToken(fdEmail.text_body, "/clinic/invite");
  await anon.json(`/api/auth/invite/${fdToken}`, "POST", { name: "QA Front Desk", password: QA_PASS });
  const fd = new HttpSession();
  const fdSecret = await fd.login("qa-frontdesk@example.com", QA_PASS, "clinic");
  await fd.json(`/api/clinics/${clinicId}/appointments`, "GET", undefined, 200);
  await fd.json(`/api/clinics/${clinicId}/patients`, "GET", undefined, 200);
  await fd.json(`/api/clinics/${clinicId}/users`, "GET", undefined, 403);
  await fd.json(`/api/clinics/${clinicId}/widget`, "GET", undefined, 403);
  await fd.json(`/api/clinics/${clinicId}/analytics`, "GET", undefined, 403);

  const teamData = await owner.json<{ members: any[]; invites: any[] }>(`/api/clinics/${clinicId}/users`, "GET");
  const ownerMember = teamData.members.find((m) => m.email === "qa-owner@example.com");
  assert.ok(ownerMember);
  await owner.json(`/api/clinics/${clinicId}/users/${ownerMember.id}`, "DELETE", undefined, 400);

  // Patients: create + insurance check + edit + duplicate detection + detail shape + CSV export
  const pat = await owner.json<any>(`/api/clinics/${clinicId}/patients`, "POST", {
    firstName: "QA",
    lastName: "Patient",
    email: "qa-patient@example.com",
    phone: "+919800000001",
    dob: "1992-05-10",
    gender: "Female",
    notes: "QA record",
    insurance: { carrier: "QA Insurance Co", memberId: "QA-123" },
  }, [200, 201]);
  assert.equal(pat.insurance?.carrier, "QA Insurance Co");
  await owner.json(`/api/clinics/${clinicId}/patients/${pat.id}`, "PATCH", { notes: "Updated QA note" });
  await owner.json(`/api/clinics/${clinicId}/patients`, "POST", {
    firstName: "QA",
    lastName: "Dup",
    email: "qa-patient@example.com",
    phone: "+919800000002",
    dob: "1992-05-10",
  }, 409);
  const patList = await owner.json<{ items: any[] }>(`/api/clinics/${clinicId}/patients`, "GET");
  assert.ok(patList.items.some((p) => p.id === pat.id && typeof p._count?.appointments === "number"));
  const patDetail = await owner.json<any>(`/api/clinics/${clinicId}/patients/${pat.id}`, "GET");
  assert.equal(patDetail.firstName, "QA");
  assert.equal(patDetail.notes, "Updated QA note");
  assert.ok(Array.isArray(patDetail.appointments));
  const patCsv = await owner.raw(`/api/clinics/${clinicId}/patients/export`);
  assert.equal(patCsv.status, 200);
  assert.ok(patCsv.text.includes("qa-patient@example.com"));

  // Manual booking (pending) -> confirm -> reschedule -> note -> no_show -> cancel + CSV export
  const slotWall0 = previewSlots.slots[0].start;
  const slotWall1 = previewSlots.slots[1].start;
  const manualAppt = await owner.json<any>(`/api/clinics/${clinicId}/appointments`, "POST", {
    reasonId: reason.id,
    providerId: prov.id,
    locationId: loc.id,
    start: slotWall0,
    patientType: "existing",
    patient: { firstName: "QA", lastName: "Patient", dob: "1992-05-10", phone: "+919800000001", email: "qa-patient@example.com" },
    insurance: { hasInsurance: false },
    status: "pending",
  }, [200, 201]);
  await owner.json(`/api/clinics/${clinicId}/appointments/${manualAppt.id}/status`, "POST", { status: "confirmed" });
  await owner.json(`/api/clinics/${clinicId}/appointments/${manualAppt.id}/reschedule`, "POST", { start: slotWall1, providerId: prov.id });
  await owner.json(`/api/clinics/${clinicId}/appointments/${manualAppt.id}/notes`, "POST", { text: "QA staff note" }, [200, 201]);
  await owner.json(`/api/clinics/${clinicId}/appointments/${manualAppt.id}/status`, "POST", { status: "no_show" });

  // Second manual booking to test staff cancellation (use a non-overlapping later slot)
  const slotWallCancel = previewSlots.slots[previewSlots.slots.length - 1].start;
  const manualCancelAppt = await owner.json<any>(`/api/clinics/${clinicId}/appointments`, "POST", {
    reasonId: reason.id,
    providerId: prov.id,
    locationId: loc.id,
    start: slotWallCancel,
    patientType: "existing",
    patient: { firstName: "QA", lastName: "Patient", dob: "1992-05-10", phone: "+919800000001", email: "qa-patient@example.com" },
    insurance: { hasInsurance: false },
    status: "confirmed",
  }, [200, 201]);
  await owner.json(`/api/clinics/${clinicId}/appointments/${manualCancelAppt.id}/status`, "POST", { status: "cancelled", declineReason: "QA cleanup cancel" });
  const apptCsv = await owner.raw(`/api/clinics/${clinicId}/appointments/export`);
  assert.equal(apptCsv.status, 200);
  assert.ok(apptCsv.text.includes("QA Dental Checkup"));

  const cOverview1 = await owner.json<any>(`/api/clinics/${clinicId}/overview`, "GET");
  assert.ok(cOverview1.completedSteps >= 6);
  const cAnalytics = await owner.json<any>(`/api/clinics/${clinicId}/analytics`, "GET");
  assert.ok(cAnalytics.summary && Array.isArray(cAnalytics.overTime) && Array.isArray(cAnalytics.bySource));

  // Support ticket round-trip: clinic -> admin (public reply + internal note) -> clinic (sees reply, not internal note)
  const cTicket = await owner.json<any>(`/api/clinics/${clinicId}/tickets`, "POST", {
    subject: "QA Support Check",
    category: "question",
    priority: "normal",
    body: "Testing ticket creation from clinic workspace.",
  }, [200, 201]);
  await admin2.json(`/api/admin/tickets/${cTicket.id}/messages`, "POST", { body: "QA Internal Note Hidden", internal: true }, [200, 201]);
  await admin2.json(`/api/admin/tickets/${cTicket.id}/messages`, "POST", { body: "QA Admin Reply", internal: false }, [200, 201]);
  const cTickets = await owner.json<any[]>(`/api/clinics/${clinicId}/tickets`, "GET");
  const matchedTicket = cTickets.find((t) => t.id === cTicket.id);
  assert.ok(matchedTicket?.messages.some((m: any) => m.body.includes("QA Admin Reply")));
  assert.ok(!matchedTicket?.messages.some((m: any) => m.body.includes("QA Internal Note Hidden")), "Internal notes must stay hidden from clinics");

  // Settings: profile update + clinic audit + slug change + redirect + restore
  await owner.json(`/api/clinics/${clinicId}/profile`, "PATCH", { phone: "+919876543219" });
  const cAudit = await owner.json<{ entries: any[]; total: number }>(`/api/clinics/${clinicId}/audit`, "GET");
  assert.ok(cAudit.entries.length > 0);
  await owner.json("/api/auth/reauth", "POST", { password: QA_PASS });
  await owner.json(`/api/clinics/${clinicId}/slug`, "PATCH", { slug: "qa-test-clinic-renamed" });
  const slugRedirectCheck = await anon.json<any>("/api/public/clinics/qa-test-clinic", "GET");
  assert.equal(slugRedirectCheck.redirectToSlug, "qa-test-clinic-renamed");
  await owner.json(`/api/clinics/${clinicId}/slug`, "PATCH", { slug: "qa-test-clinic" });

  // ---------- FLOW D: Patient Booking & Manage Link ----------
  console.log("==> Flow D: Public booking page SEO, hold, verification, specific provider, manual approval, cutoff, unavailable, suspended");
  const bookPageHtml = await anon.raw("/book/qa-test-clinic");
  assert.equal(bookPageHtml.status, 200);
  assert.ok(bookPageHtml.text.includes("Book an appointment at QA Test Clinic"), "Booking page must have SEO title");
  assert.ok(bookPageHtml.text.includes('"@type":"Dentist"'), "Booking page must include Dentist JSON-LD");

  const bundle = await anon.json<any>("/api/public/clinics/qa-test-clinic", "GET");
  assert.equal(bundle.status, "live");
  const bookDay = format(addDays(new Date(), 2), "yyyy-MM-dd");
  const avail = await anon.json<Record<string, number>>(`/api/public/clinics/qa-test-clinic/availability?reasonId=${reason.id}&locationId=${loc.id}&from=${bookDay}&days=14&providerId=any`, "GET");
  const openDay = Object.entries(avail).find(([, n]) => n > 0)?.[0];
  assert.ok(openDay, "Expected available public day");
  const pubSlots = await anon.json<any[]>(`/api/public/clinics/qa-test-clinic/slots?reasonId=${reason.id}&locationId=${loc.id}&date=${openDay}&providerId=any`, "GET");
  assert.ok(pubSlots.length >= 4, "Expected >=4 slots for booking & reschedule");

  const sessionId = "qa_session_123456";
  const hold = await anon.json<{ id: string; expiresAt: number; slot: { providerId: string } }>("/api/public/clinics/qa-test-clinic/holds", "POST", {
    reasonId: reason.id,
    locationId: loc.id,
    start: pubSlots[0].start.slice(0, 16),
    providerId: "any",
    sessionId,
  });
  assert.ok(hold.id && hold.slot?.providerId);

  // Email verification: wrong code fails (twice), real code succeeds
  const otpAt = new Date().toISOString();
  await anon.json("/api/public/clinics/qa-test-clinic/verify/send", "POST", { email: "qa-patient@example.com", sessionId });
  const otpEmail = await waitForMessageLog(clinicId, "qa-patient@example.com", "booking_verification_code", otpAt, true);
  const otpCode = extractSixDigitCode(otpEmail.body);
  await anon.json("/api/public/clinics/qa-test-clinic/verify/confirm", "POST", { email: "qa-patient@example.com", sessionId, code: "000000" }, 400);
  await anon.json("/api/public/clinics/qa-test-clinic/verify/confirm", "POST", { email: "qa-patient@example.com", sessionId, code: "111111" }, 400);
  await anon.json("/api/public/clinics/qa-test-clinic/verify/confirm", "POST", { email: "qa-patient@example.com", sessionId, code: otpCode });

  // Complete booking ("Any available") with source + UTM + check confirmation + clinic notification emails
  const bookAt = new Date().toISOString();
  const booking = await anon.json<any>("/api/public/clinics/qa-test-clinic/bookings", "POST", {
    reasonId: reason.id,
    providerId: hold.slot.providerId,
    locationId: loc.id,
    start: pubSlots[0].start.slice(0, 16),
    patientType: "new",
    patient: { firstName: "QA", lastName: "Patient", dob: "1992-05-10", phone: "+919800000001", email: "qa-patient@example.com" },
    insurance: { hasInsurance: false },
    consentAccepted: true,
    holdId: hold.id,
    sessionId,
    idempotencyKey: `qa-idem-${Date.now()}`,
    source: "booking_page",
    utm: { source: "google", medium: "cpc", campaign: "qa_campaign" },
  }, [200, 201]);
  assert.ok(booking.id && booking.status === "confirmed");

  const apptsAfter = await owner.json<any[]>(`/api/clinics/${clinicId}/appointments?from=${openDay}&to=${openDay}`, "GET");
  const matchedAppt = apptsAfter.find((a) => a.id === booking.id);
  assert.ok(matchedAppt, "Booked appointment visible in clinic appointments");
  assert.equal(matchedAppt.source, "booking_page");
  assert.equal(matchedAppt.utm?.source, "google");

  const confEmail = await waitForMessageLog(clinicId, "qa-patient@example.com", "booking_confirmed", bookAt, true);
  await waitForMessageLog(clinicId, "qa-owner@example.com", "clinic_new_booking", bookAt, true);

  // Manage link -> view -> reschedule -> old token invalid -> cancel
  const manageToken1 = extractLinkToken(confEmail.body, "/manage");
  const manageView = await anon.json<any>(`/api/public/manage/${manageToken1}`, "GET");
  assert.equal(manageView.canModify, true);

  const reschAt = new Date().toISOString();
  const reschSlot = pubSlots[pubSlots.length - 1];
  await anon.json(`/api/public/manage/${manageToken1}/reschedule`, "POST", { start: reschSlot.start.slice(0, 16), providerId: reschSlot.providerId });
  await anon.raw(`/api/public/manage/${manageToken1}`).then((r) => assert.ok(r.status === 404 || r.status === 400, "Old manage token must be invalidated"));
  const reschEmail = await waitForMessageLog(clinicId, "qa-patient@example.com", "booking_rescheduled", reschAt, true);
  const manageToken2 = extractLinkToken(reschEmail.body, "/manage");
  await anon.json(`/api/public/manage/${manageToken2}/cancel`, "POST", { note: "QA cancel test" });

  // Specific provider booking + manual approval mode (autoConfirm: false -> pending -> clinic approve)
  const specSlots = await anon.json<any[]>(`/api/public/clinics/qa-test-clinic/slots?reasonId=${reason.id}&locationId=${loc.id}&date=${openDay}&providerId=${prov2.id}`, "GET");
  assert.ok(specSlots.length > 0, "Expected slots for specific provider");
  await owner.json(`/api/clinics/${clinicId}/widget`, "PUT", { ...widgetCfg, autoConfirm: false });
  const pendingAt = new Date().toISOString();
  const pendingBooking = await anon.json<any>("/api/public/clinics/qa-test-clinic/bookings", "POST", {
    reasonId: reason.id,
    providerId: prov2.id,
    locationId: loc.id,
    start: specSlots[0].start.slice(0, 16),
    patientType: "existing",
    patient: { firstName: "QA", lastName: "Patient", dob: "1992-05-10", phone: "+919800000001", email: "qa-patient@example.com" },
    insurance: { hasInsurance: false },
    consentAccepted: true,
    sessionId,
    idempotencyKey: `qa-idem-pend-${Date.now()}`,
    source: "widget",
    utm: {},
  }, [200, 201]);
  assert.equal(pendingBooking.status, "pending");
  await waitForMessageLog(clinicId, "qa-patient@example.com", "booking_pending", pendingAt);
  const approveAt = new Date().toISOString();
  await owner.json(`/api/clinics/${clinicId}/appointments/${pendingBooking.id}/status`, "POST", { status: "confirmed" });
  const approveMsg = await waitForMessageLog(clinicId, "qa-patient@example.com", "booking_approved", approveAt, true);

  // Cutoff check: set cutoffHours=72 (> ~48h away) and confirm manage link enforces cutoff
  await owner.json(`/api/clinics/${clinicId}/widget`, "PUT", { ...widgetCfg, cutoffHours: 72 });
  const cutTok = extractLinkToken(approveMsg.body, "/manage");
  const cutView = await anon.json<any>(`/api/public/manage/${cutTok}`, "GET");
  assert.equal(cutView.canModify, false);
  assert.ok(cutView.cutoffMessage && cutView.cutoffMessage.includes("72"), "Expected cutoff message");
  await owner.json(`/api/clinics/${clinicId}/widget`, "PUT", { ...widgetCfg, cutoffHours: 2, autoConfirm: true });

  // Widget disabled state & suspended clinic 404 check
  await owner.json(`/api/clinics/${clinicId}/widget`, "PUT", { ...widgetCfg, widgetEnabled: false });
  const disabledBundle = await anon.json<any>("/api/public/clinics/qa-test-clinic", "GET");
  assert.equal(disabledBundle.status, "unavailable");
  assert.equal(disabledBundle.unavailableReason, "booking_disabled");
  await owner.json(`/api/clinics/${clinicId}/widget`, "PUT", { ...widgetCfg, widgetEnabled: true });

  await admin2.json(`/api/admin/clinics/${clinicId}`, "PATCH", { status: "suspended" });
  const suspendedApi = await anon.raw("/api/public/clinics/qa-test-clinic");
  assert.equal(suspendedApi.status, 404, "Suspended clinic API must return 404");
  const suspendedPage = await anon.raw("/book/qa-test-clinic");
  assert.equal(suspendedPage.status, 404, "Suspended clinic page must return 404");
  await admin2.json(`/api/admin/clinics/${clinicId}`, "PATCH", { status: "active" });

  // ---------- FLOW E: Embed ----------
  console.log("==> Flow E: /embed.js, /widget/qa-test-clinic CSP, /embed-demo");
  const embedJs = await anon.raw("/embed.js");
  assert.equal(embedJs.status, 200);
  assert.ok(embedJs.text.includes("kivi:resize") && embedJs.text.includes("kivi:close") && embedJs.text.includes("kivi:booked"));
  const widgetPage = await anon.raw("/widget/qa-test-clinic");
  assert.equal(widgetPage.status, 200);
  const csp = widgetPage.headers.get("content-security-policy") ?? "";
  assert.ok(csp.includes("frame-ancestors"), "Widget must send CSP frame-ancestors header");
  const demoPage = await anon.raw("/embed-demo");
  assert.equal(demoPage.status, 200);
  const demoClinics = await anon.json<{ clinics: { slug: string }[] }>("/api/public/demo-clinics", "GET");
  assert.ok(demoClinics.clinics.some((c) => c.slug === "qa-test-clinic"));

  if (!KEEP) {
    console.log("==> Cleaning up QA data (pass --keep to retain)...");
    await cleanupQaData();
  } else {
    console.log(`==> Keeping QA data (--keep):`);
    console.log(JSON.stringify({ clinicId, slug: "qa-test-clinic", adminSecret, agentSecret, ownerSecret, fdSecret }));
  }
  console.log("ALL QA API FLOWS PASSED!");
}

run()
  .catch((err) => {
    console.error("QA API FAILED:", err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
