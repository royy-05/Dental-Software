import { handler, idParams } from "@/server/http";
import { clinicResetMemberTwoFactor } from "@/server/auth/accounts";

export const POST = handler(
  {
    summary: "Owner-only: reset a team member's 2FA and require fresh TOTP enrollment at next login",
    access: { kind: "clinic", permission: "users:remove_owner" },
    requireReauth: true,
    params: idParams("userId"),
  },
  async ({ clinicId, params, actor }) => {
    await clinicResetMemberTwoFactor(clinicId, params.userId, actor);
    return { ok: true };
  },
);
