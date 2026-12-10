import { env } from "@/lib/env";

/**
 * Next.js server startup hook. Validates environment variables on runtime boot
 * (skipped during `next build` static collection phase).
 */
export function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    env();
  }
}
