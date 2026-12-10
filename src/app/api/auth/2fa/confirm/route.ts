import { z } from "zod";
import { handler } from "@/server/http";
import { confirmTotpSetup } from "@/server/auth/accounts";

export const POST = handler(
  {
    summary: "Confirm TOTP enrolment and receive 10 single-use recovery codes",
    access: { kind: "user", allowDuringTwoFactorSetup: true },
    body: z.object({ code: z.string().regex(/^\d{6}$/) }),
  },
  async ({ auth, body, actor }) => confirmTotpSetup(auth.userId, body.code, actor),
);
