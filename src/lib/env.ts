import { z } from "zod";

/**
 * Environment validation at startup using Zod.
 * Fails loudly with exact variable names when required settings are missing or invalid.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  POSTGRES_PORT: z.string().optional().default("5432"),

  DATABASE_URL: z
    .string({
      message: "DATABASE_URL is required (runtime kivi_app connection).",
    })
    .min(1, "DATABASE_URL cannot be empty."),
  DIRECT_DATABASE_URL: z
    .string({
      message: "DIRECT_DATABASE_URL is required (migration/seed connection).",
    })
    .min(1, "DIRECT_DATABASE_URL cannot be empty."),
  TEST_DATABASE_URL: z.string().optional(),
  TEST_DIRECT_DATABASE_URL: z.string().optional(),

  AUTH_SECRET: z
    .string({
      message: "AUTH_SECRET is required (32-byte base64 secret).",
    })
    .min(16, "AUTH_SECRET must be at least 16 characters."),
  AUTH_TRUST_HOST: z.string().optional().default("true"),
  APP_ENCRYPTION_KEY: z
    .string({
      message: "APP_ENCRYPTION_KEY is required (32-byte base64 key).",
    })
    .refine(
      (val) => {
        try {
          return Buffer.from(val, "base64").length === 32;
        } catch {
          return false;
        }
      },
      {
        message: "APP_ENCRYPTION_KEY must be exactly 32 bytes when base64 decoded.",
      },
    ),
  LINK_SIGNING_SECRET: z
    .string({
      message: "LINK_SIGNING_SECRET is required (32-byte base64 secret).",
    })
    .min(16, "LINK_SIGNING_SECRET must be at least 16 characters."),

  APP_BASE_URL: z.string().url("APP_BASE_URL must be a valid URL.").default("http://localhost:3000"),
  PUBLIC_CONTACT_EMAIL: z
    .string()
    .trim()
    .email("PUBLIC_CONTACT_EMAIL must be a valid email address.")
    .default("contact@kivihealth.example.com"),

  // Initial Super Admin seeded idempotently by db:setup
  SUPER_ADMIN_EMAIL: z
    .string({
      message: "SUPER_ADMIN_EMAIL is required.",
    })
    .trim()
    .email("SUPER_ADMIN_EMAIL must be a valid email address."),
  SUPER_ADMIN_NAME: z
    .string({
      message: "SUPER_ADMIN_NAME is required.",
    })
    .trim()
    .min(1, "SUPER_ADMIN_NAME cannot be empty.")
    .default("Platform Admin"),
  SUPER_ADMIN_PASSWORD: z
    .string({
      message: "SUPER_ADMIN_PASSWORD is required.",
    })
    .min(12, "SUPER_ADMIN_PASSWORD must be at least 12 characters."),

  // Email delivery over SMTP (falls back to console output when SMTP_HOST is empty)
  SMTP_HOST: z.string().optional().default(""),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional().default(587),
  SMTP_SECURE: z.string().optional().default("false"),
  SMTP_USER: z.string().optional().default(""),
  SMTP_PASS: z.string().optional().default(""),
  EMAIL_FROM: z.string().trim().min(1).default("Kivi Health <no-reply@kivihealth.example.com>"),
  EMAIL_DRIVER: z.enum(["smtp", "console", "memory"]).optional(),

  TRUST_PROXY: z.string().optional().default("false"),
  TRUST_PROXY_HOPS: z.string().optional().default("1"),
  EMBED_ALLOWED_ORIGINS: z.string().optional().default(""),
  APP_VERSION: z.string().optional().default("0.2.0"),
  PRISMA_LOG: z.string().optional(),
  TEST_MODE: z
    .enum(["true", "false"])
    .optional()
    .default("false")
    .transform((v) => v === "true"),

  // Opt-in demo data script configuration (never required by the web app itself)
  DEMO_DATA_ENABLED: z
    .enum(["true", "false"])
    .optional()
    .default("false")
    .transform((v) => v === "true"),
  DEMO_PASSWORD: z.string().optional().default(""),
  DEMO_TOTP_SECRET: z.string().optional().default(""),
  DEMO_ALLOW_PRODUCTION: z
    .enum(["true", "false"])
    .optional()
    .default("false")
    .transform((v) => v === "true"),
  DEMO_ALLOW_MIXED: z
    .enum(["true", "false"])
    .optional()
    .default("false")
    .transform((v) => v === "true"),
});

export type Env = z.infer<typeof envSchema>;

let parsedEnv: Env | null = null;

export function validateEnv(customEnv?: Record<string, string | undefined>): Env {
  const source = customEnv ?? process.env;
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const errorMessages = result.error.issues.map((issue) => {
      const varName = issue.path.join(".");
      return `  [${varName}]: ${issue.message}`;
    });
    const fullMessage = [
      "",
      "=======================================================",
      "ENVIRONMENT CONFIGURATION ERROR",
      "=======================================================",
      ...errorMessages,
      "Check your .env file against .env.example.",
      "=======================================================",
      "",
    ].join("\n");
    console.error(fullMessage);
    throw new Error(`Environment validation failed:\n${errorMessages.join("\n")}`);
  }

  return result.data;
}

export function env(): Env {
  if (!parsedEnv) {
    parsedEnv = validateEnv();
  }
  return parsedEnv;
}

export function linkSecret(): string {
  const s = env().LINK_SIGNING_SECRET;
  if (!s) {
    if (process.env.NODE_ENV === "test") return "test-link-secret-0123456789";
    throw new Error("LINK_SIGNING_SECRET is not set");
  }
  return s;
}

export function encryptionKey(): Buffer {
  const raw = env().APP_ENCRYPTION_KEY;
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new Error("APP_ENCRYPTION_KEY must be 32 bytes, base64 encoded");
  }
  return key;
}

export function publicContactEmail(): string {
  return process.env.PUBLIC_CONTACT_EMAIL || "contact@kivihealth.example.com";
}

/** Returns true when TEST_MODE="true" to relax security controls during the testing phase. */
export function isTestMode(): boolean {
  if (typeof window !== "undefined") return false;
  if (parsedEnv) return parsedEnv.TEST_MODE;
  const raw = process.env.TEST_MODE;
  if (raw === undefined) return false;
  try {
    return env().TEST_MODE;
  } catch {
    return raw === "true";
  }
}
