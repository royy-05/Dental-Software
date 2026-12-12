import { z } from "zod";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { resolveClinicSlug } from "@/server/services/public";
import { emailVerificationValid, sendBookingVerificationCode } from "@/server/services/verification";
import { enqueueMessages } from "@/server/jobs/queue";
import { zEmail, zSessionId } from "@/lib/schemas";
import { slugParams } from "@/server/public-params";

export const POST = handler(
  {
    summary: "Send 6-digit email verification code for patient booking",
    access: { kind: "public", rateLimit: "publicHoldPerIp" },
    params: slugParams,
    body: z.object({
      email: zEmail,
      sessionId: zSessionId,
    }),
  },
  async ({ params, body, ip }) => {
    const clinicId = await resolveClinicSlug(params.slug);
    const already = await withTenant(clinicId, (tx) =>
      emailVerificationValid(tx, { clinicId, email: body.email, sessionId: body.sessionId }),
    );
    if (already) {
      return { ok: true, alreadyVerified: true, resendAfterSec: 0 };
    }
    const r = await sendBookingVerificationCode(clinicId, { email: body.email, sessionId: body.sessionId, ip });
    await enqueueMessages(r.jobs);
    return {
      ok: true,
      alreadyVerified: false,
      resendAfterSec: r.resendAfterSec,
      ...(r.devCode ? { devCode: r.devCode } : {}),
    };
  },
);
