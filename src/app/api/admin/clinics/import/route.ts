import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { validateSlugError, normalizeSlug } from "@/lib/slugs";
import { registerClinic, slugTaken } from "@/server/services/admin";
import { dispatchEmailJobs } from "@/server/messaging/templates";

const csvRow = z.object({
  name: z.string().trim().default(""),
  slug: z.string().trim().default(""),
  specialty: z.string().trim().default("dental"),
  country: z.string().trim().default(""),
  timeZone: z.string().trim().default("Asia/Dubai"),
  currency: z.string().trim().default("USD"),
  phone: z.string().trim().default(""),
  address: z.string().trim().default(""),
  planId: z.string().trim().default("starter"),
  groupId: z.string().trim().optional(),
  ownerName: z.string().trim().default(""),
  ownerEmail: z.string().trim().toLowerCase().default(""),
});

const bodySchema = z.object({
  mode: z.enum(["preview", "commit"]),
  rows: z.array(csvRow).min(1).max(200),
});

export const POST = handler(
  {
    summary: "CSV import of clinics with dry-run validation preview and confirmed creation",
    access: { kind: "platform", permission: "clinics:write" },
    body: bodySchema,
  },
  async ({ body, actor }) => {
    const emailLogIds: string[] = [];

    const outcome = await withPlatform(async (tx) => {
      const plans = await tx.plan.findMany({ select: { id: true, name: true } });
      const groups = await tx.clinicGroup.findMany({ select: { id: true, name: true } });
      const seenSlugs = new Set<string>();
      const results: {
        rowNumber: number;
        valid: boolean;
        errors: string[];
        normalized: {
          name: string;
          slug: string;
          specialty: "dental" | "physio" | "dermatology";
          country: string;
          timeZone: string;
          currency: string;
          phone: string;
          address: string;
          planId: string;
          groupId: string | null;
          ownerName: string;
          ownerEmail: string;
        };
      }[] = [];

      for (let i = 0; i < body.rows.length; i++) {
        const raw = body.rows[i];
        const errors: string[] = [];
        const slug = normalizeSlug(raw.slug || raw.name.replace(/[^a-zA-Z0-9]+/g, "-"));
        const slugErr = slug ? validateSlugError(slug) : "Slug is required.";
        if (!raw.name) errors.push("Clinic name is required.");
        if (slugErr) errors.push(slugErr);
        if (seenSlugs.has(slug)) errors.push(`Duplicate slug "${slug}" in CSV.`);
        if (!slugErr && (await slugTaken(tx, slug))) errors.push(`Slug "${slug}" already exists in database.`);
        seenSlugs.add(slug);

        if (!raw.country) errors.push("Country is required.");
        if (!raw.timeZone || raw.timeZone.length < 3) errors.push("Valid timeZone is required.");
        if (!raw.ownerName) errors.push("Owner name is required.");
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.ownerEmail)) errors.push("Valid ownerEmail is required.");

        const matchedPlan = plans.find((p) => p.id === raw.planId || p.name.toLowerCase() === raw.planId.toLowerCase());
        if (!matchedPlan) errors.push(`Unknown plan "${raw.planId}".`);

        let matchedGroupId: string | null = null;
        if (raw.groupId) {
          const mg = groups.find((g) => g.id === raw.groupId || g.name.toLowerCase() === raw.groupId!.toLowerCase());
          if (!mg) errors.push(`Unknown group "${raw.groupId}".`);
          else matchedGroupId = mg.id;
        }

        const spec = raw.specialty.toLowerCase();
        const specialty: "dental" | "physio" | "dermatology" =
          spec === "physio" || spec === "dermatology" ? spec : "dental";

        results.push({
          rowNumber: i + 1,
          valid: errors.length === 0,
          errors,
          normalized: {
            name: raw.name,
            slug,
            specialty,
            country: raw.country,
            timeZone: raw.timeZone,
            currency: (raw.currency || "USD").toUpperCase(),
            phone: raw.phone,
            address: raw.address,
            planId: matchedPlan?.id ?? raw.planId,
            groupId: matchedGroupId,
            ownerName: raw.ownerName,
            ownerEmail: raw.ownerEmail,
          },
        });
      }

      const validRows = results.filter((r) => r.valid);
      const errorCount = results.length - validRows.length;

      if (body.mode === "preview") {
        return { mode: "preview" as const, total: results.length, validCount: validRows.length, errorCount, rows: results };
      }

      let created = 0;
      for (const r of validRows) {
        const res = await registerClinic(tx, r.normalized, actor);
        emailLogIds.push(res.emailLogId);
        created++;
      }

      await audit(tx, actor, {
        action: `Imported ${created} clinics from CSV`,
        category: "clinic",
        target: `${created} created, ${errorCount} skipped`,
      });

      return { mode: "commit" as const, created, errorCount, rows: results };
    });

    if (emailLogIds.length) await dispatchEmailJobs(emailLogIds);
    return outcome;
  },
);
