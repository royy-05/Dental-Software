import { z } from "zod";
import { handler } from "@/server/http";
import { withPlatform, withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { conflict } from "@/server/errors";
import { slugTaken } from "@/server/services/admin";
import { zSlug } from "@/lib/schemas";

const body = z.object({ slug: zSlug });

export const PATCH = handler(
  { summary: "Change clinic URL slug (owner only, requires re-authentication; records slug history redirect)", access: { kind: "clinic", permission: "settings:slug", requireReauth: true }, body },
  async ({ clinicId, body, actor }) => {
    const taken = await withPlatform((ptx) => slugTaken(ptx, body.slug, clinicId));
    if (taken) throw conflict("That slug is already in use.");
    return withTenant(clinicId, async (tx) => {
      const current = await tx.clinic.findUniqueOrThrow({ where: { id: clinicId } });
      if (current.slug === body.slug) return { slug: current.slug, unchanged: true };
      await tx.clinicSlugHistory.upsert({
        where: { oldSlug: current.slug },
        create: { clinicId, oldSlug: current.slug },
        update: { clinicId },
      });
      await tx.clinicSlugHistory.deleteMany({ where: { clinicId, oldSlug: body.slug } });
      await tx.clinic.update({ where: { id: clinicId }, data: { slug: body.slug } });
      await audit(tx, actor, {
        action: `Changed clinic slug from "${current.slug}" to "${body.slug}"`,
        category: "settings",
        target: current.name,
        clinicId,
        before: { slug: current.slug },
        after: { slug: body.slug },
      });
      return { slug: body.slug, previousSlug: current.slug };
    });
  },
);
