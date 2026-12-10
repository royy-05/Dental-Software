import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const BASE_URL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;
const USE_DEV = process.env.E2E_DEV === "1" || process.env.E2E_DEV === "true";

function serverEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined) out[k] = v;
  }
  out.APP_BASE_URL = BASE_URL;
  out.DEMO_MODE = USE_DEV ? (process.env.DEMO_MODE ?? "true") : "false";
  return out;
}

/**
 * End-to-end tests against a built Next.js server (`next build && next start`) on a fixed port
 * by default so compilation delays never cause spurious timeouts. Set E2E_DEV=1 to run against `next dev`.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    ...devices["Desktop Chrome"],
  },
  webServer: {
    command: USE_DEV
      ? `npx next dev -p ${PORT}`
      : process.env.CI
        ? `npx next start -p ${PORT}`
        : `npx next build && npx next start -p ${PORT}`,
    url: `${BASE_URL}/login`,
    reuseExistingServer: USE_DEV && !process.env.CI,
    timeout: 240_000,
    env: serverEnv(),
  },
});
