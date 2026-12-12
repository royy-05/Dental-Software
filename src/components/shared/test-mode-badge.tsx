import { isTestMode } from "@/lib/env";

/** Fixed amber indicator shown on admin, clinic, and booking pages when TEST_MODE=true. */
export function TestModeBadge() {
  if (!isTestMode()) return null;
  return (
    <div
      role="status"
      aria-label="Test mode active"
      className="pointer-events-none fixed right-3 bottom-3 z-50 select-none rounded-full border border-amber-400 bg-amber-100 px-2.5 py-1 font-mono text-[11px] font-bold tracking-wider text-amber-950 shadow-sm"
    >
      TEST MODE
    </div>
  );
}
