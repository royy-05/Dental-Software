import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { revokeOtherSessions } from "@/server/auth/login";

export const DELETE = handler(
  { summary: "Revoke all other active sessions for the current user", access: { kind: "user" } },
  async ({ auth, actor }) => {
    await revokeOtherSessions(auth.userId, auth.sessionId);
    await withPlatform((tx) => audit(tx, actor, { action: "Revoked all other active sessions", category: "security", target: auth.email }));
    return { ok: true };
  },
);
