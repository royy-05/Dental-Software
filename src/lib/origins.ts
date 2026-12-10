/**
 * Parse a comma- or whitespace-separated list of allowed embed origins (scheme + host[:port]).
 * Ignores malformed entries so header/CSP directives cannot be injected.
 */
export function parseAllowedOrigins(raw: string | undefined): string[] {
  if (!raw) return [];
  const out: string[] = [];
  for (const token of raw.split(/[\s,]+/)) {
    const trimmed = token.trim();
    if (!trimmed) continue;
    try {
      const url = new URL(trimmed);
      if ((url.protocol === "https:" || url.protocol === "http:") && !out.includes(url.origin)) {
        out.push(url.origin);
      }
    } catch {
      // Skip invalid URL entries
    }
  }
  return out;
}

/** Build the frame-ancestors value for /book/* routes (always allows 'self' plus EMBED_ALLOWED_ORIGINS). */
export function bookFrameAncestors(raw: string | undefined): string {
  const allowed = parseAllowedOrigins(raw);
  return allowed.length ? `'self' ${allowed.join(" ")}` : "'self'";
}

/** Extract normalized lowercased hosts (host[:port]) from allowed origins. */
export function parseAllowedOriginHosts(raw: string | undefined): string[] {
  return parseAllowedOrigins(raw).map((o) => new URL(o).host.toLowerCase());
}
