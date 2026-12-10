import { NextResponse } from "next/server";
import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform } from "@/server/db";
import { audit } from "@/server/audit";
import { parseCsv, toCsv } from "@/lib/csv";
import { badRequest } from "@/server/errors";
import { zName, zText } from "@/lib/schemas";

const querySchema = z.object({
  category: z.string().max(60).optional(),
  includeArchived: z.enum(["true", "false"]).optional().default("true"),
  format: z.enum(["json", "csv"]).optional().default("json"),
});

export const GET = handler(
  { summary: "Global library visit reasons (filterable, CSV export)", access: { kind: "platform", permission: "libraries:write" }, query: querySchema },
  async ({ query }) =>
    withPlatform(async (tx) => {
      const where: Record<string, unknown> = {};
      if (query.includeArchived === "false") where.archived = false;
      if (query.category && query.category !== "all") where.category = query.category;

      const items = await tx.libraryReason.findMany({ where, orderBy: [{ category: "asc" }, { name: "asc" }] });

      if (query.format === "csv") {
        const csv = toCsv(
          ["name", "description", "category", "duration", "patientType", "specialty", "archived"],
          items.map((r) => [r.name, r.description, r.category, r.duration, r.patientType, r.specialty, r.archived ? "true" : "false"]),
        );
        return new NextResponse(csv, {
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": 'attachment; filename="kivi-library-reasons.csv"',
          },
        });
      }

      return { items };
    }),
);

const createSingleSchema = z.object({
  mode: z.literal("single").optional(),
  name: zName(120),
  description: zText(300).optional().default(""),
  category: z.string().trim().min(1).max(60).optional().default("general"),
  duration: z.number().int().min(5).max(480).optional().default(30),
  patientType: z.enum(["new", "existing", "both"]).optional().default("both"),
  specialty: z.string().trim().min(1).max(40).optional().default("general"),
});

const importSchema = z.object({
  mode: z.literal("import"),
  csv: z.string().min(1).max(500_000),
});

export const POST = handler(
  { summary: "Create a global library visit reason or import CSV", access: { kind: "platform", permission: "libraries:write" }, body: z.union([importSchema, createSingleSchema]) },
  async ({ body, actor }) =>
    withPlatform(async (tx) => {
      if (body.mode === "import") {
        const parsed = parseCsv(body.csv);
        if (parsed.rows.length === 0) throw badRequest("No rows found in CSV.");
        let created = 0;
        for (const r of parsed.rows) {
          const name = (r.name ?? "").trim();
          if (!name) continue;
          const duration = Math.min(480, Math.max(5, Number(r.duration) || 30));
          const patientType = r.patienttype === "new" || r.patienttype === "existing" ? r.patienttype : "both";
          await tx.libraryReason.create({
            data: {
              name: name.slice(0, 120),
              description: (r.description ?? "").slice(0, 300),
              category: (r.category || "general").slice(0, 60),
              duration,
              patientType,
              specialty: (r.specialty || "general").slice(0, 40),
              archived: r.archived === "true",
            },
          });
          created++;
        }
        await audit(tx, actor, { action: `Imported ${created} library reasons from CSV`, category: "library", target: "Visit reasons library" });
        return { imported: created };
      }

      const item = await tx.libraryReason.create({
        data: {
          name: body.name,
          description: body.description ?? "",
          category: body.category ?? "general",
          duration: body.duration ?? 30,
          patientType: body.patientType ?? "both",
          specialty: body.specialty ?? "general",
        },
      });
      await audit(tx, actor, { action: "Created library visit reason", category: "library", target: item.name, after: item });
      return item;
    }),
);
