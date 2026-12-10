import { z } from "zod";
import { handler } from "@/server/http";
import { adminResetTwoFactor } from "@/server/auth/accounts";
import { zId } from "@/lib/schemas";

export const POST = handler(
  {
    summary: "Reset a platform user's TOTP 2FA and force re-setup at next login (requires re-auth)",
    access: { kind: "platform", permission: "users:write" },
    requireReauth: true,
    params: z.object({ id: zId }),
  },
  async ({ params, actor }) => {
    await adminResetTwoFactor(params.id, actor);
    return { ok: true };
  },
);
