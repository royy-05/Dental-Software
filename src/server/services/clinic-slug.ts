import { auth } from "@/auth";
import { withPlatform } from "../db";
import { clinicRole, loadSession, type AuthContext } from "../auth/context";
import type { Role } from "@/types";

export interface ResolvedClinicSlug {
  clinic: {
    id: string;
    name: string;
    slug: string;
    specialty: string;
    status: string;
    timeZone: string;
    currency: string;
    logoUrl: string | null;
    isDemo: boolean;
  };
  role: Role;
  auth: AuthContext;
}

export type SlugLookupResult =
  | { kind: "unauthenticated" }
  | { kind: "needs_2fa" }
  | { kind: "not_found" }
  | { kind: "redirect"; currentSlug: string }
  | { kind: "ok"; data: ResolvedClinicSlug };

/**
 * Resolves /clinic/[slug]/* strictly on the server:
 * - Verifies session is valid and 2FA setup is complete.
 * - Matches current clinic.slug OR historical slug from ClinicSlugHistory.
 * - Verifies signed-in user holds an active role in that clinic (returns 404, not 403, so existence is never leaked).
 */
export async function resolveClinicSlugForUser(rawSlug: string): Promise<SlugLookupResult> {
  const session = await auth();
  const sid = (session as unknown as { sid?: string } | null)?.sid;
  if (!sid) return { kind: "unauthenticated" };

  const ctx = await loadSession(sid, { ip: "ssr", touch: false });
  if (!ctx) return { kind: "unauthenticated" };
  if (ctx.needsTwoFactorSetup) return { kind: "needs_2fa" };

  const normalized = rawSlug.trim().toLowerCase();
  if (!normalized) return { kind: "not_found" };

  return withPlatform(async (tx) => {
    let redirectedFromOldSlug = false;
    let clinic = await tx.clinic.findUnique({
      where: { slug: normalized },
      select: { id: true, name: true, slug: true, specialty: true, status: true, deletedAt: true, timeZone: true, currency: true, logoUrl: true, isDemo: true },
    });

    if (!clinic) {
      const history = await tx.clinicSlugHistory.findUnique({
        where: { oldSlug: normalized },
        include: {
          clinic: {
            select: { id: true, name: true, slug: true, specialty: true, status: true, deletedAt: true, timeZone: true, currency: true, logoUrl: true, isDemo: true },
          },
        },
      });
      if (history?.clinic) {
        clinic = history.clinic;
        redirectedFromOldSlug = true;
      }
    }

    if (!clinic) return { kind: "not_found" };
    if ((clinic.deletedAt || clinic.status === "suspended") && !ctx.platformRole) {
      return { kind: "not_found" };
    }

    const role = clinicRole(ctx, clinic.id);
    if (!role) return { kind: "not_found" };

    if (redirectedFromOldSlug) {
      return { kind: "redirect", currentSlug: clinic.slug };
    }

    return {
      kind: "ok",
      data: {
        clinic: {
          id: clinic.id,
          name: clinic.name,
          slug: clinic.slug,
          specialty: clinic.specialty,
          status: clinic.status,
          timeZone: clinic.timeZone,
          currency: clinic.currency,
          logoUrl: clinic.logoUrl,
          isDemo: clinic.isDemo,
        },
        role,
        auth: ctx,
      },
    };
  });
}
