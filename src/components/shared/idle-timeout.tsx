"use client";

import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { signOut } from "next-auth/react";
import { IDLE_TIMEOUT_MS, TEST_MODE_IDLE_TIMEOUT_MS } from "@/server/auth/session-constants";

/**
 * Client side of the idle timeout. Mirrors the server idle check so an open browser
 * signs out cleanly and redirects to /admin/login.
 */
export function IdleTimeout({ testMode = false }: { testMode?: boolean }) {
  const qc = useQueryClient();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timeoutMs = testMode ? TEST_MODE_IDLE_TIMEOUT_MS : IDLE_TIMEOUT_MS;
  useEffect(() => {
    const expire = async () => {
      qc.clear();
      const loginBase = window.location.pathname.startsWith("/clinic") ? "/clinic/login" : "/admin/login";
      await signOut({ redirectTo: `${loginBase}?reason=expired&next=${encodeURIComponent(window.location.pathname + window.location.search)}` });
    };
    const reset = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(expire, timeoutMs);
    };
    const events: (keyof WindowEventMap)[] = ["pointerdown", "keydown", "scroll", "touchstart"];
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    document.addEventListener("visibilitychange", reset);
    reset();
    return () => {
      events.forEach((e) => window.removeEventListener(e, reset));
      document.removeEventListener("visibilitychange", reset);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [qc, timeoutMs]);
  return null;
}
