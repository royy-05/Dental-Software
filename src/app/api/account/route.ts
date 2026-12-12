import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { zName } from "@/lib/schemas";

export const GET = handler(
  { summary: "Account security details: profile, active sessions and unused recovery code count", access: { kind: "user" } },
  async ({ auth }) =>
    withPlatform(async (tx) => {
      const [user, sessions, unusedCodes] = await Promise.all([
        tx.user.findUniqueOrThrow({ where: { id: auth.userId }, select: { id: true, name: true, email: true, platformRole: true, twoFactor: true, passwordChangedAt: true, lastLoginAt: true } }),
        tx.authSession.findMany({
          where: { userId: auth.userId, revokedAt: null, expiresAt: { gt: new Date() } },
          orderBy: { lastSeenAt: "desc" },
        }),
        tx.recoveryCode.count({ where: { userId: auth.userId, usedAt: null } }),
      ]);
      return {
        user: {
          ...user,
          passwordChangedAt: user.passwordChangedAt?.toISOString() ?? null,
          lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
        },
        unusedRecoveryCodes: unusedCodes,
        recoveryCodesRemaining: unusedCodes,
        sessions: sessions.map((s) => ({
          id: s.id,
          ip: s.ip ?? "unknown",
          userAgent: s.userAgent ?? "Unknown browser",
          createdAt: s.createdAt.toISOString(),
          lastSeenAt: s.lastSeenAt.toISOString(),
          expiresAt: s.expiresAt.toISOString(),
          current: s.id === auth.sessionId,
          isCurrent: s.id === auth.sessionId,
        })),
      };
    }),
);

export const PATCH = handler(
  { summary: "Update own display name", access: { kind: "user" }, body: z.object({ name: zName() }) },
  async ({ auth, body, actor }) =>
    withPlatform(async (tx) => {
      const current = await tx.user.findUniqueOrThrow({ where: { id: auth.userId } });
      const updated = await tx.user.update({ where: { id: auth.userId }, data: { name: body.name } });
      await audit(tx, actor, {
        action: "Updated own profile name",
        category: "user",
        target: current.email,
        before: { name: current.name },
        after: { name: updated.name },
      });
      return { id: updated.id, name: updated.name, email: updated.email };
    }),
);
