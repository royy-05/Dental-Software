import { z } from "zod";
import { handler } from "@/server/http";
import { changePassword } from "@/server/auth/accounts";
import { forbidden } from "@/server/errors";

export const POST = handler(
  {
    summary: "Change own password (needs current password; blocked during impersonation)",
    access: { kind: "user" },
    body: z.object({ current: z.string().min(1).max(256), next: z.string().min(1).max(256) }),
  },
  async ({ body, auth, actor }) => {
    if (auth.impersonation) throw forbidden("Cannot change password while impersonating.");
    await changePassword(auth.userId, body.current, body.next, actor, auth.sessionId);
    return { ok: true };
  },
);
