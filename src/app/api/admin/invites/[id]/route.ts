import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { resendInviteById, revokeInviteById } from "@/server/auth/accounts";
import { dispatchEmailJobs } from "@/server/messaging/templates";
import { zId } from "@/lib/schemas";

const paramsSchema = z.object({ id: zId });

export const POST = handler(
  { summary: "Resend a pending platform or clinic owner invite", access: { kind: "platform", permission: "users:write" }, params: paramsSchema },
  async ({ params, actor }) => {
    const out = await withPlatform((tx) => resendInviteById(tx, actor, params.id));
    await dispatchEmailJobs([out.emailLogId]);
    return { ok: true };
  },
);

export const DELETE = handler(
  { summary: "Revoke a pending platform or clinic owner invite", access: { kind: "platform", permission: "users:write" }, params: paramsSchema },
  async ({ params, actor }) => {
    await withPlatform((tx) => revokeInviteById(tx, actor, params.id));
    return { ok: true };
  },
);
