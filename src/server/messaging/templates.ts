import { escapeHtml } from "./email";
import type { Tx } from "../db";
import { QUEUES, getBoss } from "../jobs/queue";
import { log } from "../log";

export type PlatformEmailTemplate =
  | {
      key: "platform_invite";
      inviterName: string;
      inviteeName: string;
      roleLabel: string;
      inviteUrl: string;
      expiresDays: number;
    }
  | {
      key: "clinic_owner_invite";
      inviterName: string;
      ownerName: string;
      clinicName: string;
      inviteUrl: string;
      expiresDays: number;
    }
  | {
      key: "password_reset";
      recipientName: string;
      resetUrl: string;
      expiresMinutes: number;
    }
  | {
      key: "password_changed";
      recipientName: string;
      accountUrl: string;
      changedAt: string;
    }
  | {
      key: "new_device_login";
      recipientName: string;
      ip: string;
      userAgent: string;
      at: string;
      accountUrl: string;
    }
  | {
      key: "test_email";
      requestedBy: string;
      driverLabel: string;
      sentAt: string;
    }
  | {
      key: "two_factor_reset";
      recipientName: string;
      resetByName: string;
      loginUrl: string;
    }
  | {
      key: "clinic_staff_invite";
      inviterName: string;
      staffName: string;
      clinicName: string;
      roleLabel: string;
      inviteUrl: string;
      expiresDays: number;
    }
  | {
      key: "ticket_reply";
      clinicName: string;
      subject: string;
      replyAuthor: string;
      body: string;
    }
  | {
      key: "patient_booking_notice";
      clinicName: string;
      patientName: string;
      subject: string;
      headline: string;
      bodyText: string;
      details: { label: string; value: string }[];
      manageUrl?: string;
    };

export function baseAppUrl(): string {
  return (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

function renderEmailShell(opts: {
  title: string;
  preview: string;
  paragraphs: string[];
  ctaLabel?: string;
  ctaUrl?: string;
  meta?: { label: string; value: string }[];
  footerNote?: string;
}): { text: string; html: string } {
  const textParts = [opts.title, "", ...opts.paragraphs];
  if (opts.meta?.length) {
    textParts.push("");
    for (const m of opts.meta) textParts.push(`${m.label}: ${m.value}`);
  }
  if (opts.ctaUrl) {
    textParts.push("", `${opts.ctaLabel ?? "Open link"}: ${opts.ctaUrl}`);
  }
  textParts.push("", opts.footerNote ?? "If you did not expect this message, you can safely ignore it.", "", "Kivi Health Booking Platform");
  const text = textParts.join("\n");

  const metaHtml = opts.meta?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;background:#F7F6F2;border:1px solid #E2E5E1;border-radius:8px;padding:12px 16px;">
        ${opts.meta
          .map(
            (m) =>
              `<tr><td style="padding:4px 0;font-size:13px;color:#52615F;width:130px;">${escapeHtml(m.label)}</td><td style="padding:4px 0;font-size:13px;color:#0B2E2B;font-weight:600;">${escapeHtml(m.value)}</td></tr>`,
          )
          .join("")}
      </table>`
    : "";

  const buttonHtml = opts.ctaUrl
    ? `<div style="margin:26px 0;">
        <a href="${escapeHtml(opts.ctaUrl)}" style="display:inline-block;background:#0D4F4B;color:#FFFFFF;text-decoration:none;font-size:15px;font-weight:600;padding:12px 24px;border-radius:8px;">${escapeHtml(opts.ctaLabel ?? "Open link")}</a>
      </div>
      <p style="margin:0 0 16px;font-size:12px;color:#52615F;word-break:break-all;">Or paste this URL in your browser: <a href="${escapeHtml(opts.ctaUrl)}" style="color:#0D4F4B;">${escapeHtml(opts.ctaUrl)}</a></p>`
    : "";

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F7F6F2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1A2B2A;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F6F2;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border:1px solid #DCE1DC;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background:#0B2E2B;padding:20px 28px;">
              <span style="display:inline-block;font-size:16px;font-weight:700;color:#FFFFFF;letter-spacing:-0.01em;">Kivi Health</span>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h1 style="margin:0 0 14px;font-size:21px;line-height:1.3;color:#0B2E2B;">${escapeHtml(opts.title)}</h1>
              ${opts.paragraphs.map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#273B39;">${escapeHtml(p)}</p>`).join("")}
              ${metaHtml}
              ${buttonHtml}
              <hr style="border:none;border-top:1px solid #E8ECE8;margin:24px 0 16px;">
              <p style="margin:0;font-size:12px;line-height:1.5;color:#52615F;">${escapeHtml(opts.footerNote ?? "If you did not expect this email, please disregard it.")}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { text, html };
}

export function renderPlatformEmail(tpl: PlatformEmailTemplate): { subject: string; text: string; html: string } {
  switch (tpl.key) {
    case "platform_invite": {
      const subject = `Invitation to join Kivi Health Admin (${tpl.roleLabel})`;
      return {
        subject,
        ...renderEmailShell({
          title: `You have been invited as ${tpl.roleLabel}`,
          preview: `${tpl.inviterName} invited you to Kivi Health.`,
          paragraphs: [
            `Hello ${tpl.inviteeName},`,
            `${tpl.inviterName} invited you to join the Kivi Health platform administration team with the ${tpl.roleLabel} role.`,
            `Use the button below to set your password and complete mandatory two-factor authentication setup. This invitation expires in ${tpl.expiresDays} days.`,
          ],
          ctaLabel: "Accept invite and set password",
          ctaUrl: tpl.inviteUrl,
          meta: [
            { label: "Invited by", value: tpl.inviterName },
            { label: "Role", value: tpl.roleLabel },
            { label: "Expires in", value: `${tpl.expiresDays} days` },
          ],
        }),
      };
    }
    case "clinic_owner_invite": {
      const subject = `Set up your ${tpl.clinicName} owner account on Kivi Health`;
      return {
        subject,
        ...renderEmailShell({
          title: `Welcome ${tpl.clinicName} to Kivi Health`,
          preview: `${tpl.inviterName} created a clinic workspace for ${tpl.clinicName}.`,
          paragraphs: [
            `Hello ${tpl.ownerName},`,
            `${tpl.inviterName} registered ${tpl.clinicName} on the Kivi Health Booking Platform and assigned you as the Clinic Owner.`,
            `Use the button below to accept your owner invitation and set your password. This link expires in ${tpl.expiresDays} days.`,
          ],
          ctaLabel: "Set clinic owner password",
          ctaUrl: tpl.inviteUrl,
          meta: [
            { label: "Clinic", value: tpl.clinicName },
            { label: "Invited by", value: tpl.inviterName },
            { label: "Expires in", value: `${tpl.expiresDays} days` },
          ],
        }),
      };
    }
    case "password_reset": {
      const subject = "Reset your Kivi Health password";
      return {
        subject,
        ...renderEmailShell({
          title: "Reset your password",
          preview: "Single-use password reset link for Kivi Health.",
          paragraphs: [
            `Hello ${tpl.recipientName},`,
            "We received a request to reset your Kivi Health password. Use the button below to choose a new password. All existing active sessions will be signed out once your password is updated.",
          ],
          ctaLabel: "Choose a new password",
          ctaUrl: tpl.resetUrl,
          meta: [{ label: "Expires in", value: `${tpl.expiresMinutes} minutes (single use)` }],
        }),
      };
    }
    case "password_changed": {
      const subject = "Your Kivi Health password was changed";
      return {
        subject,
        ...renderEmailShell({
          title: "Password updated",
          preview: "Security notice: your password was changed.",
          paragraphs: [
            `Hello ${tpl.recipientName},`,
            "Your Kivi Health password was just changed. If you made this change, no further action is needed.",
            "If you did not authorize this change, contact a Super Admin immediately to revoke sessions and lock your account.",
          ],
          ctaLabel: "Review account security",
          ctaUrl: tpl.accountUrl,
          meta: [{ label: "Changed at", value: tpl.changedAt }],
        }),
      };
    }
    case "new_device_login": {
      const subject = "New sign-in detected on your Kivi Health account";
      return {
        subject,
        ...renderEmailShell({
          title: "Sign-in from a new device or location",
          preview: "Review recent login activity on your Kivi Health account.",
          paragraphs: [
            `Hello ${tpl.recipientName},`,
            "Your account just signed in from a device or IP address not previously seen on this account.",
          ],
          ctaLabel: "Review active sessions",
          ctaUrl: tpl.accountUrl,
          meta: [
            { label: "IP address", value: tpl.ip },
            { label: "Device", value: tpl.userAgent || "Unknown client" },
            { label: "Time (UTC)", value: tpl.at },
          ],
        }),
      };
    }
    case "test_email": {
      const subject = "Kivi Health SMTP test email";
      return {
        subject,
        ...renderEmailShell({
          title: "SMTP configuration test succeeded",
          preview: "Test message triggered from the Kivi Health admin System tab.",
          paragraphs: [
            "This test message confirms that your Kivi Health email queue and configured transport driver are functioning correctly.",
          ],
          meta: [
            { label: "Requested by", value: tpl.requestedBy },
            { label: "Transport", value: tpl.driverLabel },
            { label: "Sent at (UTC)", value: tpl.sentAt },
          ],
        }),
      };
    }
    case "two_factor_reset": {
      const subject = "Your Kivi Health two-factor authentication was reset";
      return {
        subject,
        ...renderEmailShell({
          title: "Two-factor authentication reset notice",
          preview: "You will be prompted to set up 2FA on your next login.",
          paragraphs: [
            `Hello ${tpl.recipientName},`,
            `An administrator (${tpl.resetByName}) reset your two-factor authentication credentials and invalidated prior recovery codes.`,
            "At your next sign-in, you will be required to enroll a new authenticator app and save fresh recovery codes.",
          ],
          ctaLabel: "Sign in to set up 2FA",
          ctaUrl: tpl.loginUrl,
        }),
      };
    }
    case "clinic_staff_invite": {
      const subject = `You are invited to join ${tpl.clinicName} on Kivi Health`;
      return {
        subject,
        ...renderEmailShell({
          title: `Join ${tpl.clinicName} as ${tpl.roleLabel}`,
          preview: `${tpl.inviterName} invited you to the clinic team at ${tpl.clinicName}.`,
          paragraphs: [
            `Hello ${tpl.staffName},`,
            `${tpl.inviterName} invited you to join ${tpl.clinicName} on Kivi Health with the ${tpl.roleLabel} role.`,
            `Use the button below to activate your account, choose a password and complete mandatory two-factor authentication setup. This invitation expires in ${tpl.expiresDays} days.`,
          ],
          ctaLabel: "Accept clinic invite",
          ctaUrl: tpl.inviteUrl,
          meta: [
            { label: "Clinic", value: tpl.clinicName },
            { label: "Role", value: tpl.roleLabel },
            { label: "Invited by", value: tpl.inviterName },
            { label: "Expires in", value: `${tpl.expiresDays} days` },
          ],
        }),
      };
    }
    case "ticket_reply": {
      const subject = `Update on support ticket (${tpl.clinicName}): ${tpl.subject}`;
      return {
        subject,
        ...renderEmailShell({
          title: tpl.subject,
          preview: `Reply from ${tpl.replyAuthor}`,
          paragraphs: [
            `${tpl.replyAuthor} posted an update on your support ticket for ${tpl.clinicName}:`,
            tpl.body,
          ],
        }),
      };
    }
    case "patient_booking_notice": {
      return {
        subject: tpl.subject,
        ...renderEmailShell({
          title: tpl.headline,
          preview: `${tpl.clinicName}: ${tpl.headline}`,
          paragraphs: [
            `Hello ${tpl.patientName},`,
            ...tpl.bodyText.split(/\n{2,}/).filter((p) => p.trim().length > 0),
          ],
          meta: tpl.details,
          ctaLabel: tpl.manageUrl ? "Manage appointment" : undefined,
          ctaUrl: tpl.manageUrl,
          footerNote: `Sent on behalf of ${tpl.clinicName}.`,
        }),
      };
    }
  }
}

/**
 * Create an EmailLog row inside the caller's transaction (`withPlatform`) and return its id
 * so the caller can enqueue it onto pg-boss after commit.
 */
export async function queuePlatformEmail(
  tx: Tx,
  opts: { to: string; template: PlatformEmailTemplate; clinicId?: string | null },
): Promise<string> {
  const rendered = renderPlatformEmail(opts.template);
  const row = await tx.emailLog.create({
    data: {
      clinicId: opts.clinicId ?? null,
      to: opts.to.trim().toLowerCase(),
      templateKey: opts.template.key,
      subject: rendered.subject,
      textBody: rendered.text,
      htmlBody: rendered.html,
      status: "queued",
    },
  });
  return row.id;
}

/**
 * Enqueue one or more EmailLog ids into pg-boss after the enclosing transaction commits.
 * Failures are logged gracefully so the periodic sweep picks up missed jobs.
 */
export async function dispatchEmailJobs(emailLogIds: string[]): Promise<void> {
  if (!emailLogIds.length) return;
  const b = await getBoss();
  if (!b) return;
  for (const emailLogId of emailLogIds) {
    try {
      await b.send(
        QUEUES.sendEmail,
        { emailLogId },
        { singletonKey: emailLogId, retryLimit: 3, retryBackoff: true, expireInSeconds: 120 },
      );
    } catch (e) {
      log.warn("Could not enqueue email job", {
        emailLogId,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }
}
