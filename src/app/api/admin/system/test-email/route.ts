import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { smtpStatus } from "@/server/messaging/email";
import { dispatchEmailJobs, queuePlatformEmail } from "@/server/messaging/templates";
import { zEmail } from "@/lib/schemas";

export const POST = handler(
  {
    summary: "Send a test email through pg-boss using SMTP or the console fallback",
    access: { kind: "platform", permission: "system:write" },
    body: z.object({ to: zEmail }),
  },
  async ({ body, actor }) => {
    const smtp = smtpStatus();
    const emailLogId = await withPlatform(async (tx) => {
      const id = await queuePlatformEmail(tx, {
        to: body.to,
        template: {
          key: "test_email",
          requestedBy: actor.name,
          driverLabel: smtp.configured ? `SMTP (${smtp.host}:${smtp.port})` : "Console fallback (SMTP_HOST empty)",
          sentAt: new Date().toISOString(),
        },
      });
      await audit(tx, actor, {
        action: "Sent SMTP test email",
        category: "settings",
        target: body.to,
      });
      return id;
    });

    await dispatchEmailJobs([emailLogId]);
    return { ok: true, emailLogId, driver: smtp.driver };
  },
);
