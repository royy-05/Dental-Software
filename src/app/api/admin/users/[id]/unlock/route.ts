import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { notFound } from "@/server/errors";
import { zId } from "@/lib/schemas";

export const POST = handler(
  { summary: "Unlock a temporarily locked user account", access: { kind: "platform", permission: "users:write" }, params: z.object({ id: zId }) },
  async ({ params, actor }) =>
    withPlatform(async (tx) => {
      const u = await tx.user.findUnique({ where: { id: params.id } });
      if (!u) throw notFound("User");

      const row = await tx.user.update({
        where: { id: u.id },
        data: { failedLogins: 0, lockedUntil: null },
      });

      await audit(tx, actor, {
        action: "Unlocked user account",
        category: "security",
        target: u.email,
        before: { failedLogins: u.failedLogins, lockedUntil: u.lockedUntil?.toISOString() ?? null },
        after: { failedLogins: 0, lockedUntil: null },
      });

      return { ok: true, id: row.id };
    }),
);
