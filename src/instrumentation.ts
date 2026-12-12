import { env, isTestMode } from "@/lib/env";
import { log } from "@/server/log";

/**
 * Next.js server startup hook. Validates environment variables on runtime boot
 * (skipped during `next build` static collection phase).
 */
export function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    env();
    if (isTestMode()) {
      log.warn("TEST_MODE is enabled: 2FA enforcement, lockouts, re-auth, and strict rate limits are relaxed. Set TEST_MODE=false before real clinics.");
    }
  }
}
