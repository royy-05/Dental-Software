import { totp } from "../src/server/auth/totp";

const secret = process.argv[2]?.trim();
if (!secret) {
  console.error("Usage: npx tsx scripts/dev-totp.ts <BASE32_SECRET>");
  process.exit(1);
}

console.log(totp(secret));
