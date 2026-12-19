import type { PrismaClient } from "@prisma/client";

export interface DemoGuardOptions {
  requirePassword?: boolean;
  checkMixed?: boolean;
}

export function extractDbName(url: string): string {
  try {
    const parsed = new URL(url);
    return decodeURIComponent(parsed.pathname.replace(/^\/+/, "")).split("?")[0] ?? "";
  } catch {
    const match = url.match(/\/([^/?#]+)(?:[?#]|$)/);
    return match?.[1] ?? "";
  }
}

export function assertDemoEnvGuards(opts: DemoGuardOptions = {}): {
  dbUrl: string;
  demoPassword: string;
  demoTotpSecret: string;
} {
  if (process.env.DEMO_DATA_ENABLED !== "true") {
    throw new Error(
      "Refusing to run: DEMO_DATA_ENABLED is not \"true\". Set DEMO_DATA_ENABLED=true in your environment to opt in.",
    );
  }

  const dbUrl = process.env.DIRECT_DATABASE_URL ?? process.env.DATABASE_URL ?? "";
  if (!dbUrl) {
    throw new Error("Refusing to run: DIRECT_DATABASE_URL (or DATABASE_URL) is missing.");
  }

  if (process.env.NODE_ENV === "production") {
    const dbName = extractDbName(dbUrl);
    if (process.env.DEMO_ALLOW_PRODUCTION !== "true" || !dbName.toLowerCase().includes("demo")) {
      throw new Error(
        `Refusing to run in production: requires DEMO_ALLOW_PRODUCTION=true AND a database name containing "demo" (got "${dbName || "unknown"}").`,
      );
    }
  }

  const demoPassword = process.env.DEMO_PASSWORD ?? "";
  if (opts.requirePassword && demoPassword.length < 12) {
    throw new Error("Refusing to run: DEMO_PASSWORD must be set and at least 12 characters long.");
  }

  const demoTotpSecret = (process.env.DEMO_TOTP_SECRET ?? "").trim().replace(/\s+/g, "").toUpperCase();
  return { dbUrl, demoPassword, demoTotpSecret };
}

export async function assertDemoNotMixed(client: PrismaClient): Promise<void> {
  if (process.env.DEMO_ALLOW_MIXED === "true") return;
  const nonDemoClinics = await client.clinic.count({ where: { isDemo: false } });
  if (nonDemoClinics > 0) {
    throw new Error(
      `Refusing to seed demo data: found ${nonDemoClinics} non-demo clinic(s). Use a dedicated demo database or set DEMO_ALLOW_MIXED=true.`,
    );
  }
}
