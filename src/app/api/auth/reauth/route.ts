import { z } from "zod";
import { handler } from "@/server/http";
import { reauthenticateSession } from "@/server/auth/accounts";

export const POST = handler(
  {
    summary: "Re-authenticate current session with password or TOTP code before sensitive actions",
    access: { kind: "user" },
    body: z.object({
      password: z.string().min(1).max(256).optional(),
      code: z.string().regex(/^\d{6}$/).optional(),
    }),
  },
  async ({ auth, body, actor }) => {
    await reauthenticateSession(auth, body, actor);
    return { ok: true, reauthenticatedAt: new Date().toISOString() };
  },
);
