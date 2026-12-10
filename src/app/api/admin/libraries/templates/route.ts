import { NextResponse } from "next/server";
import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { badRequest } from "@/server/errors";
import { parseCsv, toCsv } from "@/lib/csv";
import { zName, zText } from "@/lib/schemas";

const querySchema = z.object({
  category: z.string().max(60).optional(),
  includeArchived: z.enum(["true", "false"]).optional().default("true"),
  format: z.enum(["json", "csv"]).optional().default("json"),
});

export const GET = handler(
  { summary: "Global email message template library (CSV export supported)", access: { kind: "platform", permission: "libraries:write" }, query: querySchema },
  async ({ query }) =>
    withPlatform(async (tx) => {
      const where: Record<string, unknown> = { clinicId: null, channel: "email" };
      if (query.includeArchived === "false") where.archived = false;
      if (query.category && query.category !== "all") where.category = query.category;

      const items = await tx.messageTemplate.findMany({ where, orderBy: [{ category: "asc" }, { event: "asc" }] });

      if (query.format === "csv") {
        const csv = toCsv(
          ["name", "event", "category", "subject", "body", "enabled", "archived"],
          items.map((t) => [t.name, t.event, t.category, t.subject, t.body, t.enabled ? "true" : "false", t.archived ? "true" : "false"]),
        );
        return new NextResponse(csv, {
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": 'attachment; filename="kivi-library-templates.csv"',
          },
        });
      }

      return { items };
    }),
);

const singleSchema = z.object({
  mode: z.literal("single").optional(),
  name: zName(120),
  event: z.string().trim().min(2).max(60),
  category: z.string().trim().min(1).max(60).optional().default("general"),
  subject: zText(200),
  body: zText(10_000),
  enabled: z.boolean().optional().default(true),
});

const importSchema = z.object({
  mode: z.literal("import"),
  csv: z.string().min(1).max(500_000),
});

export const POST = handler(
  { summary: "Create or CSV-import global email templates", access: { kind: "platform", permission: "libraries:write" }, body: z.union([importSchema, singleSchema]) },
  async ({ body, actor }) =>
    withPlatform(async (tx) => {
      if (body.mode === "import") {
        const parsed = parseCsv(body.csv);
        if (parsed.rows.length === 0) throw badRequest("No rows found in CSV.");
        let created = 0;
        for (const r of parsed.rows) {
          const event = (r.event ?? "").trim();
          const name = (r.name ?? event).trim();
          if (!event || !r.body) continue;
          const existing = await tx.messageTemplate.findFirst({ where: { clinicId: null, event, channel: "email" } });
          if (existing) {
            await tx.messageTemplate.update({
              where: { id: existing.id },
              data: {
                name: name.slice(0, 120),
                category: (r.category || existing.category).slice(0, 60),
                subject: (r.subject ?? existing.subject).slice(0, 200),
                body: r.body.slice(0, 10_000),
                enabled: r.enabled !== "false",
                archived: r.archived === "true",
              },
            });
          } else {
            await tx.messageTemplate.create({
              data: {
                clinicId: null,
                channel: "email",
                name: name.slice(0, 120),
                event: event.slice(0, 60),
                category: (r.category || "general").slice(0, 60),
                subject: (r.subject ?? "").slice(0, 200),
                body: r.body.slice(0, 10_000),
                enabled: r.enabled !== "false",
                archived: r.archived === "true",
              },
            });
          }
          created++;
        }
        await audit(tx, actor, { action: `Imported ${created} library templates`, category: "library", target: "Message templates" });
        return { imported: created };
      }

      const existing = await tx.messageTemplate.findFirst({ where: { clinicId: null, event: body.event, channel: "email" } });
      if (existing) throw badRequest(`An email template for event "${body.event}" already exists.`);

      const created = await tx.messageTemplate.create({
        data: {
          clinicId: null,
          channel: "email",
          name: body.name,
          event: body.event,
          category: body.category ?? "general",
          subject: body.subject,
          body: body.body,
          enabled: body.enabled ?? true,
        },
      });
      await audit(tx, actor, { action: "Created library template", category: "library", target: created.name, after: created });
      return created;
    }),
);
