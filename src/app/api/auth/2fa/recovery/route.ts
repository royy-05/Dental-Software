import { handler } from "@/server/http";
import { regenerateRecoveryCodes } from "@/server/auth/accounts";
import { forbidden } from "@/server/errors";

export const POST = handler(
  { summary: "Regenerate 10 single-use 2FA recovery codes (invalidates prior codes)", access: { kind: "user" }, requireReauth: true },
  async ({ auth, actor }) => {
    if (auth.impersonation) throw forbidden("Cannot regenerate recovery codes while impersonating.");
    return regenerateRecoveryCodes(auth.userId, actor);
  },
);
