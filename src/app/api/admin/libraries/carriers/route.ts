import { NextResponse } from "next/server";
import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { badRequest } from "@/server/errors";
import { parseCsv, toCsv } from "@/lib/csv";
import { zName } from "@/lib/schemas";

const querySchema = z.object({
  category: z.string().max(60).optional(),
  includeArchived: z.enum(["true", "false"]).optional().default("true"),
  format: z.enum(["json", "csv"]).optional().default("json"),
});

export const GET = handler(
  { summary: "Master insurance carrier library (CSV export supported)", access: { kind: "platform", permission: "libraries:write" }, query: querySchema },
  async ({ query }) =>
    withPlatform(async (tx) => {
      const where: Record<string, unknown> = {};
      if (query.includeArchived === "false") where.archived = false;
      if (query.category && query.category !== "all") where.category = query.category;

      const items = await tx.insuranceCarrier.findMany({ where, orderBy: [{ category: "asc" }, { name: "asc" }] });

      if (query.format === "csv") {
        const csv = toCsv(
          ["name", "category", "archived"],
          items.map((c) => [c.name, c.category, c.archived ? "true" : "false"]),
        );
        return new NextResponse(csv, {
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": 'attachment; filename="kivi-library-insurances.csv"',
          },
        });
      }

      return { items };
    }),
);

const singleSchema = z.object({
  mode: z.literal("single").optional(),
  name: zName(120),
  category: z.string().trim().min(1).max(60).optional().default("general"),
});

const importSchema = z.object({
  mode: z.literal("import"),
  csv: z.string().min(1).max(500_000),
});

export const POST = handler(
  { summary: "Create or CSV-import global insurance carriers", access: { kind: "platform", permission: "libraries:write" }, body: z.union([importSchema, singleSchema]) },
  async ({ body, actor }) =>
    withPlatform(async (tx) => {
      if (body.mode === "import") {
        const parsed = parseCsv(body.csv);
        if (parsed.rows.length === 0) throw badRequest("No rows found in CSV.");
        let created = 0;
        for (const r of parsed.rows) {
          const name = (r.name ?? "").trim();
          if (!name) continue;
          const existing = await tx.insuranceCarrier.findUnique({ where: { name } });
          if (existing) continue;
          await tx.insuranceCarrier.create({
            data: {
              id: `ins_${name.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 36)}_${Date.now().toString(36)}`,
              name: name.slice(0, 120),
              category: (r.category || "general").slice(0, 60),
              archived: r.archived === "true",
            },
          });
          created++;
        }
        await audit(tx, actor, { action: `Imported ${created} insurance carriers`, category: "library", target: "Insurances library" });
        return { imported: created };
      }

      const c = await tx.insuranceCarrier.create({
        data: {
          id: `ins_${body.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 36)}_${Date.now().toString(36)}`,
          name: body.name,
          category: body.category ?? "general",
        },
      });
      await audit(tx, actor, { action: "Created insurance carrier", category: "library", target: c.name, after: c });
      return c;
    }),
);
