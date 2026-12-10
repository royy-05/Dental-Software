import { z } from "zod";
import { handler, zId } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { badRequest, notFound } from "@/server/errors";

export const DELETE = handler(
  { summary: "Revoke a specific active session belonging to the current user", access: { kind: "user" }, params: z.object({ id: zId }) },
  async ({ auth, params, actor }) => {
    if (params.id === auth.sessionId) throw badRequest("Use Sign out to end your current session.");
    await withPlatform(async (tx) => {
      const row = await tx.authSession.findFirst({ where: { id: params.id, userId: auth.userId, revokedAt: null } });
      if (!row) throw notFound("Session");
      await tx.authSession.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
      await audit(tx, actor, { action: "Revoked session", category: "security", target: `${auth.email} (${row.ip ?? "unknown"})` });
    });
    return { ok: true };
  },
);
