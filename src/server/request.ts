/** Client IP from the proxy chain. Only trusted when TRUST_PROXY=true, taking TRUST_PROXY_HOPS (default 1) from the right. */
export function clientIp(headers: Headers): string {
  if (process.env.TRUST_PROXY === "true") {
    const parsed = Number.parseInt(process.env.TRUST_PROXY_HOPS ?? "1", 10);
    const hops = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
    const xff = headers.get("x-forwarded-for");
    if (xff) {
      const parts = xff.split(",").map((s) => s.trim()).filter(Boolean);
      if (parts.length > 0) {
        return parts[Math.max(0, parts.length - hops)]!.slice(0, 64);
      }
    }
    const real = headers.get("x-real-ip");
    if (real) return real.trim().slice(0, 64);
  }
  return "unknown";
}

export function userAgent(headers: Headers): string {
  return (headers.get("user-agent") ?? "").slice(0, 256);
}
