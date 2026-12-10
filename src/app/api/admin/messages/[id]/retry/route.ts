import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { notFound } from "@/server/errors";
import { dispatchEmailJobs } from "@/server/messaging/templates";
import { zId } from "@/lib/schemas";

export const POST = handler(
  { summary: "Retry a failed platform email from the delivery log", access: { kind: "platform", permission: "messaging:write" }, params: z.object({ id: zId }) },
  async ({ params, actor }) => {
    const emailLog = await withPlatform(async (tx) => {
      const row = await tx.emailLog.findUnique({ where: { id: params.id } });
      if (!row) throw notFound("Email log");
      const updated = await tx.emailLog.update({
        where: { id: row.id },
        data: { status: "queued", error: null },
      });
      await audit(tx, actor, {
        action: "Retried failed email",
        category: "settings",
        target: `${row.templateKey} -> ${row.to}`,
        clinicId: row.clinicId,
      });
      return updated;
    });

    await dispatchEmailJobs([emailLog.id]);
    return { ok: true, id: emailLog.id };
  },
);
