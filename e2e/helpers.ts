import { expect, type Page, type APIRequestContext } from "@playwright/test";
import { totp } from "../src/server/auth/totp";

const SEED_TOTP_SECRET = "KIVIDEMOKIVIDEMOKIVIDEMOKIVIDEMO";
const SEED_2FA_EMAILS = new Set([
  "jordan@kivihealth.example.com",
  "robin@kivihealth.example.com",
  "sam@kivihealth.example.com",
  "olivia@brightsmile.example.com",
  "isla@clearskin.example.com",
]);

export interface DemoInfo {
  users: { email: string; name: string; platformRole: string | null; twoFactor: boolean }[];
  password: string;
  totpCode: string;
}

/** Demo credentials and current TOTP code. Falls back to seeded defaults when /api/auth/demo is off in production. */
export async function demoInfo(request: APIRequestContext, emailForHint?: string): Promise<DemoInfo> {
  const res = await request.get("/api/auth/demo");
  if (res.ok()) return res.json();
  expect(res.status()).toBe(404);
  const emails = emailForHint && !SEED_2FA_EMAILS.has(emailForHint) ? [emailForHint] : [...SEED_2FA_EMAILS];
  return {
    users: emails.map((email) => ({
      email,
      name: email,
      platformRole: null,
      twoFactor: SEED_2FA_EMAILS.has(email),
    })),
    password: process.env.SEED_DEMO_PASSWORD ?? "Demo-Passw0rd-2026",
    totpCode: totp(SEED_TOTP_SECRET),
  };
}

export async function login(page: Page, email: string, opts: { expectPath: RegExp }) {
  const info = await demoInfo(page.request, email);
  const user = info.users.find((u) => u.email === email);
  if (!user) throw new Error(`Demo user ${email} not found`);
  await page.goto("/login");
  await page.fill("#login-email", email);
  await page.fill("#login-pw", info.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  if (user.twoFactor) {
    await page.waitForSelector("#login-code");
    const fresh = await demoInfo(page.request, email);
    await page.fill("#login-code", fresh.totpCode);
    await page.getByRole("button", { name: "Sign in" }).click();
  }
  await expect(page).toHaveURL(opts.expectPath, { timeout: 30_000 });
}

export const USERS = {
  super: "jordan@kivihealth.example.com",
  support: "kim@kivihealth.example.com",
  owner: "olivia@brightsmile.example.com",
  manager: "marcus@brightsmile.example.com",
  frontDesk: "fiona@brightsmile.example.com",
};
