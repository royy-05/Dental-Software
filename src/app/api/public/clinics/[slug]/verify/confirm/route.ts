import { z } from "zod";
import { handler } from "@/server/http";
import { resolveClinicSlug } from "@/server/services/public";
import { confirmBookingVerificationCode } from "@/server/services/verification";
import { zEmail, zSessionId } from "@/lib/schemas";
import { slugParams } from "@/server/public-params";

export const POST = handler(
  {
    summary: "Verify 6-digit booking verification code and bind session for 30 minutes",
    access: { kind: "public", rateLimit: "publicHoldPerIp" },
    params: slugParams,
    body: z.object({
      email: zEmail,
      sessionId: zSessionId,
      code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit verification code"),
    }),
  },
  async ({ params, body }) => {
    const clinicId = await resolveClinicSlug(params.slug);
    return confirmBookingVerificationCode(clinicId, { email: body.email, sessionId: body.sessionId, code: body.code });
  },
);
