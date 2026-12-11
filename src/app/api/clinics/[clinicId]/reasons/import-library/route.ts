import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform, withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { badRequest } from "@/server/errors";
import { listReasons } from "@/server/services/config";
import { zId } from "@/lib/schemas";

export const GET = handler(
  { summary: "List non-archived visit reasons from the global platform library", access: { kind: "clinic", permission: "reasons:manage" } },
  async () =>
    withPlatform(async (tx) => {
      const items = await tx.libraryReason.findMany({ where: { archived: false }, orderBy: [{ category: "asc" }, { name: "asc" }] });
      return { items };
    }),
);

export const POST = handler(
  {
    summary: "Copy selected visit reasons from the platform library into this clinic",
    access: { kind: "clinic", permission: "reasons:manage" },
    body: z.object({ libraryReasonIds: z.array(zId).min(1).max(50) }),
  },
  async ({ clinicId, body, actor }) => {
    const libraryItems = await withPlatform((tx) =>
      tx.libraryReason.findMany({ where: { id: { in: body.libraryReasonIds }, archived: false } }),
    );
    if (libraryItems.length === 0) throw badRequest("No valid library reasons selected.");

    return withTenant(clinicId, async (tx) => {
      const existingNames = new Set((await tx.reason.findMany({ select: { name: true } })).map((r) => r.name.toLowerCase()));
      let maxOrder = (await tx.reason.aggregate({ _max: { order: true } }))._max.order ?? -1;
      let created = 0;

      for (const lib of libraryItems) {
        if (existingNames.has(lib.name.toLowerCase())) continue;
        maxOrder += 1;
        await tx.reason.create({
          data: {
            clinicId,
            name: lib.name,
            description: lib.description,
            longDescription: "",
            duration: lib.duration,
            patientType: lib.patientType,
            color: "#0D4F4B",
            price: null,
            estimatedValue: 0,
            visibility: "online",
            active: true,
            order: maxOrder,
            questions: [],
          },
        });
        created++;
      }

      await audit(tx, actor, {
        action: `Imported ${created} visit reason(s) from platform library`,
        category: "library",
        target: "Reasons",
        clinicId,
        after: { importedCount: created },
      });

      return { imported: created, reasons: await listReasons(tx) };
    });
  },
);
