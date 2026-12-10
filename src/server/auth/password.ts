import { hash, verify } from "@node-rs/argon2";

/** Argon2id with OWASP parameters (19 MiB, 2 iterations, 1 lane). */
const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON);
}

export async function verifyPassword(hashed: string | null | undefined, password: string): Promise<boolean> {
  if (!hashed) return false;
  try {
    return await verify(hashed, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | null = null;
export async function burnPasswordCheck(password: string): Promise<void> {
  dummyHash ??= hash("not-a-real-password-0000", ARGON);
  await verifyPassword(await dummyHash, password);
}

const COMMON = new Set(
  [
    "password",
    "password1",
    "password123",
    "password1234",
    "123456789012",
    "qwertyuiopas",
    "qwerty123456",
    "iloveyou1234",
    "letmein12345",
    "welcome12345",
    "admin1234567",
    "administrator",
    "changeme1234",
    "changeme123!",
    "passw0rd1234",
    "p@ssw0rd1234",
    "abc123456789",
    "trustno12345",
    "111111111111",
    "000000000000",
    "superadmin12",
    "kivihealth12",
  ].map((s) => s.toLowerCase()),
);

export const PASSWORD_RULES =
  "At least 12 characters, with 3 of: lower-case, upper-case, number, symbol. Cannot be a common password or contain your email.";

export function checkPasswordStrength(password: string, email?: string): string | null {
  if (password.length < 12) return "Password must be at least 12 characters.";
  if (password.length > 128) return "Password must be at most 128 characters.";
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length;
  if (classes < 3) return "Use at least 3 of: lower-case, upper-case, number, symbol.";
  const lower = password.toLowerCase();
  if (COMMON.has(lower)) return "That password is too common.";
  if (email) {
    const cleanEmail = email.trim().toLowerCase();
    if (lower.includes(cleanEmail)) return "Password must not contain your email address.";
    const local = cleanEmail.split("@")[0];
    if (local && local.length >= 3 && lower.includes(local)) return "Password must not contain your email name.";
  }
  return null;
}
