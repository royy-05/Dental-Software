import { NextResponse, type NextRequest } from "next/server";
import { z, ZodError, type ZodType } from "zod";
import { Prisma } from "@prisma/client";
import type { FeatureKey, Role } from "@/types";
import { can, type Permission } from "@/lib/permissions";
import { FEATURES } from "@/lib/features";
import { isTestMode } from "@/lib/env";
import { auth } from "@/auth";
import { ApiError, badRequest, forbidden, notFound, unauthorized } from "./errors";
import { actorOf, clinicRole, loadSession, type AuthContext } from "./auth/context";
import { clientIp, userAgent } from "./request";
import { enforce, LIMITS } from "./rate-limit";
import { withPlatform } from "./db";
import { log } from "./log";
import { audit, type Actor } from "./audit";
import { featureEnabledForClinic } from "./features";
import { parseAllowedOriginHosts } from "@/lib/origins";

const REAUTH_MAX_AGE_MS = 10 * 60 * 1000;

export type Access =
  | { kind: "public"; rateLimit?: keyof typeof LIMITS }
  | { kind: "user"; allowDuringTwoFactorSetup?: boolean }
  | { kind: "clinic"; permission: Permission; feature?: FeatureKey }
  | { kind: "platform"; permission: Permission };

export interface RouteSpec<P extends ZodType, Q extends ZodType, B extends ZodType> {
  access: Access;
  params?: P;
  query?: Q;
  body?: B;
  /** Require password or fresh 2FA re-authentication within the last 10 minutes. */
  requireReauth?: boolean;
  /** Origin validation mode for mutating methods. */
  originPolicy?: "default" | "embed" | "exempt";
  /** One line for docs/api.md */
  summary: string;
}

export interface HandlerCtx<P, Q, B> {
  req: NextRequest;
  ip: string;
  params: P;
  query: Q;
  body: B;
  auth: AuthContext;
  actor: Actor;
  role: Role | null;
  clinicId: string;
}

type RouteFn = ((req: NextRequest, ctx: { params: Promise<Record<string, string | string[]>> }) => Promise<Response>) & {
  spec: RouteSpec<ZodType, ZodType, ZodType>;
};

const clinicParams = z.object({ clinicId: z.string().min(1).max(64) });
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function headerHost(value: string | null): string | null {
  if (!value) return null;
  try {
    return new URL(value).host.toLowerCase();
  } catch {
    return null;
  }
}

async function verifyRequestOrigin(
  req: NextRequest,
  access: Access,
  rawParams: Record<string, string | string[]>,
  policy?: "default" | "embed" | "exempt",
) {
  if (!MUTATING_METHODS.has(req.method.toUpperCase())) return;
  if (policy === "exempt") return;
  const pathname = req.nextUrl.pathname;
  if (
    pathname.startsWith("/api/auth/callback") ||
    pathname.startsWith("/api/auth/signin") ||
    pathname.startsWith("/api/auth/signout") ||
    pathname.startsWith("/api/auth/csrf") ||
    pathname.startsWith("/api/auth/session") ||
    pathname.startsWith("/api/auth/providers")
  ) {
    return;
  }

  const embedMode = policy === "embed" || (!policy && access.kind === "public" && pathname.startsWith("/api/public/"));
  const allowedHosts = new Set<string>();

  const reqHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim().toLowerCase() || req.headers.get("host")?.toLowerCase() || req.nextUrl.host.toLowerCase();
  if (reqHost) allowedHosts.add(reqHost);

  const baseHost = headerHost(process.env.APP_BASE_URL ?? "http://localhost:3000");
  if (baseHost) allowedHosts.add(baseHost);

  if (embedMode) {
    for (const h of parseAllowedOriginHosts(process.env.EMBED_ALLOWED_ORIGINS)) {
      allowedHosts.add(h);
    }
    const rawSlug = typeof rawParams.slug === "string" ? rawParams.slug.trim().toLowerCase() : "";
    if (/^[a-z0-9-]{3,80}$/.test(rawSlug)) {
      const clinicRow = await withPlatform((tx) =>
        tx.clinic.findFirst({ where: { slug: rawSlug, deletedAt: null }, select: { allowedOrigins: true } }),
      ).catch(() => null);
      if (clinicRow?.allowedOrigins?.length) {
        for (const h of parseAllowedOriginHosts(clinicRow.allowedOrigins.join(" "))) {
          allowedHosts.add(h);
        }
      }
    }
  }

  const origin = req.headers.get("origin");
  if (origin !== null) {
    const h = headerHost(origin);
    if (!h || !allowedHosts.has(h)) throw forbidden("Cross-origin request blocked.");
    return;
  }

  const referer = req.headers.get("referer");
  if (referer !== null) {
    const h = headerHost(referer);
    if (!h || !allowedHosts.has(h)) throw forbidden("Cross-origin request blocked.");
    return;
  }

  if (req.headers.get("sec-fetch-site") === "cross-site" && !embedMode) {
    throw forbidden("Cross-origin request blocked.");
  }
}

export function handler<P extends ZodType = ZodType<Record<string, string>>, Q extends ZodType = ZodType<Record<string, string>>, B extends ZodType = ZodType<unknown>>(
  spec: RouteSpec<P, Q, B>,
  fn: (c: HandlerCtx<z.infer<P>, z.infer<Q>, z.infer<B>>) => Promise<unknown>,
): RouteFn {
  const route = async (req: NextRequest, routeCtx: { params: Promise<Record<string, string | string[]>> }) => {
    const ip = clientIp(req.headers);
    const ua = userAgent(req.headers);
    try {
      const pathname = req.nextUrl.pathname;
      if (!FEATURES.clinicPanel && pathname.startsWith("/api/clinics/")) throw notFound("Endpoint");
      if (!FEATURES.patientWidget && pathname.startsWith("/api/public/")) throw notFound("Endpoint");

      const rawParams = (await routeCtx.params) ?? {};
      const access = spec.access;

      await verifyRequestOrigin(req, access, rawParams, spec.originPolicy);

      // 1. authenticate
      let authCtx: AuthContext | null = null;
      if (access.kind !== "public") {
        const session = await auth();
        const sid = (session as unknown as { sid?: string } | null)?.sid;
        if (!sid) throw unauthorized();
        authCtx = await loadSession(sid, { ip, userAgent: ua, touch: req.headers.get("x-kivi-background") !== "1" });
        if (!authCtx) throw unauthorized("Your session has ended. Please sign in again.", "session_expired");
        if (authCtx.needsTwoFactorSetup && !(access.kind === "user" && access.allowDuringTwoFactorSetup)) {
          throw new ApiError(403, "two_factor_setup_required", "Set up two-factor authentication to continue.");
        }
        await enforce(`api:user:${authCtx.userId}`, LIMITS.apiPerUser.limit, LIMITS.apiPerUser.windowSec);
      } else if (access.rateLimit) {
        const l = LIMITS[access.rateLimit];
        await enforce(`${access.rateLimit}:${ip}`, l.limit, l.windowSec);
      }

      // 2. authorize
      let role: Role | null = null;
      let clinicId = "";
      if (access.kind === "clinic") {
        const p = clinicParams.safeParse(rawParams);
        if (!p.success) throw badRequest("Missing clinic id");
        clinicId = p.data.clinicId;
        role = clinicRole(authCtx!, clinicId);
        if (!role || !can(role, access.permission)) {
          await withPlatform((tx) =>
            audit(tx, actorOf(authCtx!), {
              action: `Forbidden clinic access (${access.permission})`,
              category: "security",
              target: pathname,
              clinicId,
            }),
          ).catch(() => undefined);
          throw forbidden();
        }
        if (authCtx!.impersonation && MUTATING_METHODS.has(req.method.toUpperCase())) {
          throw forbidden("Impersonation sessions are read-only.");
        }
        const clinic = await withPlatform((tx) => tx.clinic.findUnique({ where: { id: clinicId }, select: { deletedAt: true, status: true } }));
        if (!clinic || (clinic.deletedAt && !authCtx!.platformRole) || (clinic.status === "suspended" && !authCtx!.platformRole)) {
          throw notFound("Clinic");
        }
        if (access.feature && !(await featureEnabledForClinic(clinicId, access.feature))) throw forbidden("This module is not enabled for this clinic.");
      } else if (access.kind === "platform") {
        if (!authCtx!.platformRole || !can(authCtx!.platformRole, access.permission)) {
          await withPlatform((tx) =>
            audit(tx, actorOf(authCtx!), {
              action: `Forbidden admin access (${access.permission})`,
              category: "security",
              target: pathname,
            }),
          ).catch(() => undefined);
          throw forbidden();
        }
        if (authCtx!.impersonation && (access.permission === "billing:write" || access.permission === "users:write")) {
          throw forbidden("Impersonation sessions cannot modify users or billing.");
        }
        role = authCtx!.platformRole;
      }

      if (spec.requireReauth && authCtx && !isTestMode()) {
        if (Date.now() - authCtx.lastReauthAt > REAUTH_MAX_AGE_MS) {
          throw new ApiError(403, "reauth_required", "Confirm your password or 2FA code to perform this action.");
        }
      }

      // 3. validate
      const params = spec.params ? spec.params.parse(rawParams) : rawParams;
      const query = spec.query ? spec.query.parse(Object.fromEntries(req.nextUrl.searchParams)) : Object.fromEntries(req.nextUrl.searchParams);
      let body: unknown = undefined;
      if (spec.body) {
        let json: unknown;
        try {
          json = await req.json();
        } catch {
          throw badRequest("Request body must be JSON.");
        }
        body = spec.body.parse(json);
      }

      // 4. act
      const actor: Actor = authCtx ? actorOf(authCtx) : { id: "patient", name: "Patient (booking widget)", role: "patient", ip, userAgent: ua };
      if (authCtx && role && access.kind === "clinic" && !authCtx.impersonation) actor.role = role;
      const result = await fn({ req, ip, params, query, body, auth: authCtx as AuthContext, actor, role, clinicId } as HandlerCtx<z.infer<P>, z.infer<Q>, z.infer<B>>);
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true });
    } catch (err) {
      return errorResponse(err, req);
    }
  };
  return Object.assign(route, { spec: spec as unknown as RouteSpec<ZodType, ZodType, ZodType> });
}

export function errorResponse(err: unknown, req?: NextRequest): Response {
  if (err instanceof ApiError) {
    const headers: Record<string, string> = {};
    if (err.status === 429 && (err.details as { retryAfter?: number })?.retryAfter) {
      headers["Retry-After"] = String((err.details as { retryAfter: number }).retryAfter);
    }
    return NextResponse.json({ error: { code: err.code, message: err.message, details: err.details } }, { status: err.status, headers });
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: { code: "validation_error", message: "Some fields are invalid.", details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) } },
      { status: 400 },
    );
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2025") return NextResponse.json({ error: { code: "not_found", message: "Not found." } }, { status: 404 });
    if (err.code === "P2002") return NextResponse.json({ error: { code: "conflict", message: "That already exists." } }, { status: 409 });
  }
  log.error("Unhandled API error", { path: req?.nextUrl.pathname, error: err instanceof Error ? err.message : String(err) });
  return NextResponse.json({ error: { code: "internal", message: "Something went wrong." } }, { status: 500 });
}

export const zId = z.string().min(1).max(64);
export const idParams = (key: string) => z.object({ clinicId: zId, [key]: zId });
