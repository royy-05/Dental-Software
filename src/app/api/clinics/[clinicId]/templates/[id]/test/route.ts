import { handler, idParams } from "@/server/http";
import { withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { notFound } from "@/server/errors";
import { renderTemplate, templateVars } from "@/lib/notify";
import { loadClinic } from "@/server/services/clinic";
import { enqueueMessages } from "@/server/jobs/queue";
import { listLocations, listProviders, listReasons } from "@/server/services/config";
import { toWall } from "@/lib/time";
import { env } from "@/lib/env";
import type { Appointment } from "@/types";

export const POST = handler(
  { summary: "Send a test email of this template to yourself", access: { kind: "clinic", permission: "templates:manage" }, params: idParams("id") },
  async ({ clinicId, params, actor, auth }) => {
    const jobs = await withTenant(clinicId, async (tx) => {
      const t = await tx.messageTemplate.findUnique({ where: { id: params.id } });
      if (!t) throw notFound("Template");
      const [clinic, reasons, providers, locations] = await Promise.all([
        loadClinic(tx, clinicId),
        listReasons(tx),
        listProviders(tx),
        listLocations(tx),
      ]);
      const start = toWall(new Date(Date.now() + 2 * 86400000)).slice(0, 11) + "10:00";
      const sampleAppt: Appointment = {
        id: "sample-preview",
        clinicId,
        createdAt: new Date().toISOString(),
        start,
        end: start.slice(0, 11) + "10:30",
        reasonId: reasons[0]?.id ?? "",
        providerId: providers[0]?.id ?? "",
        locationId: locations[0]?.id,
        patientType: "new",
        patient: { firstName: auth.name.split(" ")[0] || "Alex", lastName: "Patient", email: auth.email, phone: clinic.phone || "+971500000000", dob: "1990-01-01" },
        bookingForSomeoneElse: false,
        insurance: { hasInsurance: false },
        answers: {},
        files: [],
        source: "direct",
        utm: {},
        status: "confirmed",
        statusHistory: [],
        notes: [],
        smsConsent: { given: false },
        bookedBy: "staff",
        token: "sample-token",
      };
      const vars = templateVars(clinic, sampleAppt, reasons[0], providers[0], env().APP_BASE_URL, locations[0]?.name ?? clinic.name);
      const row = await tx.messageLog.create({
        data: {
          clinicId,
          channel: "email",
          direction: "outbound",
          recipientType: "clinic",
          to: auth.email,
          event: "test",
          subject: `[Test] ${renderTemplate(t.subject, vars)}`,
          body: renderTemplate(t.body, vars),
          status: "queued",
        },
      });
      await audit(tx, actor, { action: `Sent test email template`, category: "template", target: "Templates", clinicId });
      return [{ messageId: row.id }];
    });
    await enqueueMessages(jobs);
    return { ok: true, messageId: jobs[0].messageId, to: auth.email };
  },
);
