import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "./auth.config";
import { FEATURES } from "./lib/features";
import { bookFrameAncestors, parseAllowedOrigins } from "./lib/origins";

const { auth } = NextAuth(authConfig);

async function resolveWidgetFrameAncestors(origin: string, pathname: string): Promise<string> {
  const envOrigins = parseAllowedOrigins(process.env.EMBED_ALLOWED_ORIGINS);
  const seg = pathname.split("/")[2] ?? "";
  let clinicOrigins: string[] = [];
  if (/^[a-z0-9-]{3,80}$/.test(seg)) {
    try {
      const res = await fetch(new URL(`/api/public/clinics/${seg}/origins`, origin), {
        cache: "no-store",
        signal: AbortSignal.timeout(400),
      });
      if (res.ok) {
        const data = (await res.json()) as { allowedOrigins?: string[] };
        clinicOrigins = parseAllowedOrigins((data.allowedOrigins ?? []).join(" "));
      }
    } catch {
      // Fallback safely to env origins + self if internal lookup times out
    }
  }
  const combined = [...new Set([...envOrigins, ...clinicOrigins])];
  return combined.length ? `'self' ${combined.join(" ")}` : bookFrameAncestors(process.env.EMBED_ALLOWED_ORIGINS);
}

function buildCsp(pathname: string, widgetFrameAncestors?: string): string {
  const isProd = process.env.NODE_ENV === "production";
  const isWidget = pathname.startsWith("/widget/");
  const frameAncestors = isWidget ? (widgetFrameAncestors ?? "'self'") : "'none'";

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

function applySecurityHeaders(res: NextResponse, pathname: string, widgetFrameAncestors?: string): NextResponse {
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.headers.set("Content-Security-Policy", buildCsp(pathname, widgetFrameAncestors));
  if (!pathname.startsWith("/widget/")) {
    res.headers.set("X-Frame-Options", "DENY");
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

export default auth(async (req) => {
  const { pathname, search } = req.nextUrl;

  if (!FEATURES.clinicPanel && pathname.startsWith("/clinic") && pathname !== "/clinic/login") {
    return applySecurityHeaders(NextResponse.rewrite(new URL("/_feature-disabled", req.nextUrl.origin), { status: 404 }), pathname);
  }
  if (!FEATURES.bookingPage && pathname.startsWith("/book")) {
    return applySecurityHeaders(NextResponse.rewrite(new URL("/_feature-disabled", req.nextUrl.origin), { status: 404 }), pathname);
  }
  if (!FEATURES.widget && pathname.startsWith("/widget")) {
    return applySecurityHeaders(NextResponse.rewrite(new URL("/_feature-disabled", req.nextUrl.origin), { status: 404 }), pathname);
  }
  if ((!FEATURES.embedDemo || process.env.NODE_ENV === "production" || process.env.DEMO_MODE === "false") && pathname === "/embed-demo") {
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

  const widgetAncestors = pathname.startsWith("/widget/")
    ? await resolveWidgetFrameAncestors(req.nextUrl.origin, pathname)
    : undefined;

  return applySecurityHeaders(NextResponse.next(), pathname, widgetAncestors);
});

export const config = {
  matcher: ["/((?!api|embed\\.js|_next/static|_next/image|favicon.ico).*)"],
};
