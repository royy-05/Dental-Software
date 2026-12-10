import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "./auth.config";
import { bookFrameAncestors } from "./lib/origins";

/**
 * Page guard: panel pages need a session cookie, otherwise redirect to /login. This only checks the signed JWT
 * (edge runtime); revocation, idle timeout and permissions are enforced by every API route.
 * Security headers and Content-Security-Policy are added to every response.
 */
const { auth } = NextAuth(authConfig);

function buildCsp(pathname: string): string {
  const isProd = process.env.NODE_ENV === "production";
  const isBook = pathname.startsWith("/book");
  const isStrictNoFrame =
    pathname.startsWith("/clinic") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/account") ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/forgot-password") ||
    pathname.startsWith("/reset-password") ||
    pathname.startsWith("/invite");

  const frameAncestors = isBook
    ? bookFrameAncestors(process.env.EMBED_ALLOWED_ORIGINS)
    : isStrictNoFrame
      ? "'none'"
      : "'self'";

  const scriptSrc = isProd ? "'self' 'unsafe-inline'" : "'self' 'unsafe-inline' 'unsafe-eval'";
  const connectSrc = isProd ? "'self'" : "'self' ws: wss:";

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src ${connectSrc}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${frameAncestors}`,
  ].join("; ");
}

export default auth((req) => {
  const { pathname, search } = req.nextUrl;
  const needsLogin = pathname.startsWith("/clinic") || pathname.startsWith("/admin") || pathname.startsWith("/account");
  if (needsLogin && !req.auth) {
    const url = new URL("/login", req.nextUrl.origin);
    url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  const res = NextResponse.next();
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.headers.set("Content-Security-Policy", buildCsp(pathname));
  if (!pathname.startsWith("/book")) {
    const deny =
      pathname.startsWith("/clinic") ||
      pathname.startsWith("/admin") ||
      pathname.startsWith("/account") ||
      pathname.startsWith("/login");
    res.headers.set("X-Frame-Options", deny ? "DENY" : "SAMEORIGIN");
  }
  if (pathname.startsWith("/clinic") || pathname.startsWith("/admin")) res.headers.set("Cache-Control", "no-store");
  return res;
});

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
