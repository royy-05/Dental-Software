import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "./auth.config";
import { FEATURES } from "./lib/features";
import { bookFrameAncestors } from "./lib/origins";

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

function applySecurityHeaders(res: NextResponse, pathname: string): NextResponse {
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
  if (pathname.startsWith("/clinic") || pathname.startsWith("/admin")) {
    res.headers.set("Cache-Control", "no-store");
  }
  return res;
}

const isPublicAdminAuthPath = (pathname: string) =>
  pathname === "/admin/login" ||
  pathname === "/admin/forgot-password" ||
  pathname.startsWith("/admin/reset-password") ||
  pathname.startsWith("/admin/invite");

const isPublicClinicAuthPath = (pathname: string) =>
  pathname === "/clinic/login" ||
  pathname === "/clinic/forgot-password" ||
  pathname.startsWith("/clinic/reset-password") ||
  pathname.startsWith("/clinic/invite");

export default auth((req) => {
  const { pathname, search } = req.nextUrl;

  if (!FEATURES.clinicPanel && pathname.startsWith("/clinic") && pathname !== "/clinic/login") {
    return applySecurityHeaders(NextResponse.rewrite(new URL("/_feature-disabled", req.nextUrl.origin), { status: 404 }), pathname);
  }
  if (!FEATURES.patientWidget && pathname.startsWith("/book")) {
    return applySecurityHeaders(NextResponse.rewrite(new URL("/_feature-disabled", req.nextUrl.origin), { status: 404 }), pathname);
  }
  if (!FEATURES.embedDemo && pathname === "/embed-demo") {
    return applySecurityHeaders(NextResponse.rewrite(new URL("/_feature-disabled", req.nextUrl.origin), { status: 404 }), pathname);
  }

  if (pathname.startsWith("/admin") && !isPublicAdminAuthPath(pathname) && !req.auth) {
    const url = new URL("/admin/login", req.nextUrl.origin);
    url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }

  if ((pathname.startsWith("/clinic") && !isPublicClinicAuthPath(pathname)) || pathname.startsWith("/account")) {
    if (!req.auth) {
      const url = new URL(FEATURES.clinicLogin ? "/clinic/login" : "/admin/login", req.nextUrl.origin);
      url.searchParams.set("next", pathname + search);
      return NextResponse.redirect(url);
    }
  }

  return applySecurityHeaders(NextResponse.next(), pathname);
});

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
