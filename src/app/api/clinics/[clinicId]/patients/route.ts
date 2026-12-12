import { z } from "zod";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { ApiError } from "@/server/errors";
import { json, normalizePatientInsurance } from "@/server/mappers";
import { zDay, zEmail, zName, zPhone, zText } from "@/lib/schemas";

const querySchema = z.object({
  q: z.string().trim().max(120).optional(),
  includeArchived: z.enum(["true", "false"]).optional().default("false"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const GET = handler(
  { summary: "Searchable, paginated clinic patient directory", access: { kind: "clinic", permission: "patients:view" }, query: querySchema },
  async ({ clinicId, query }) =>
    withTenant(clinicId, async (tx) => {
      const where: Record<string, unknown> = {};
      if (query.includeArchived === "false") where.archivedAt = null;
      if (query.q) {
        where.OR = [
          { firstName: { contains: query.q, mode: "insensitive" } },
          { lastName: { contains: query.q, mode: "insensitive" } },
          { email: { contains: query.q, mode: "insensitive" } },
          { phone: { contains: query.q, mode: "insensitive" } },
        ];
      }

      const [total, rows] = await Promise.all([
        tx.patient.count({ where }),
        tx.patient.findMany({
          where,
          include: {
            _count: { select: { appointments: true } },
            appointments: { orderBy: { start: "desc" }, take: 1, select: { start: true, status: true } },
          },
          orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
        }),
      ]);

      return {
        total,
        page: query.page,
        limit: query.limit,
        items: rows.map((p) => ({
          id: p.id,
          firstName: p.firstName,
          lastName: p.lastName,
          dob: p.dob,
          email: p.email,
          phone: p.phone,
          gender: p.gender,
          notes: p.notes,
          insurance: normalizePatientInsurance(p.insurance),
          createdAt: p.createdAt.toISOString(),
          updatedAt: p.updatedAt.toISOString(),
          archivedAt: p.archivedAt?.toISOString() ?? null,
          visitCount: p._count.appointments,
          _count: { appointments: p._count.appointments },
          lastVisitStart: p.appointments[0]?.start.toISOString().slice(0, 16) ?? null,
        })),
      };
    }),
);

const createSchema = z.object({
  firstName: zName(80),
  lastName: zName(80),
  dob: zDay,
  email: zEmail.or(z.literal("")).default(""),
  phone: zPhone.or(z.literal("")).default(""),
  gender: zText(30).default(""),
  notes: zText(2000).default(""),
  insurance: z
    .object({
      carrier: zText(120).optional(),
      carrierName: zText(120).optional(),
      memberId: zText(100).optional(),
      selfPay: z.boolean().optional(),
    })
    .optional(),
  allowDuplicate: z.boolean().optional().default(false),
});

export const POST = handler(
  { summary: "Create patient with duplicate detection by email or phone", access: { kind: "clinic", permission: "patients:edit" }, body: createSchema },
  async ({ clinicId, body, actor }) =>
    withTenant(clinicId, async (tx) => {
      const email = body.email.trim().toLowerCase();
      const phone = body.phone.trim();

      if (!body.allowDuplicate && (email || phone)) {
        const dup = await tx.patient.findFirst({
          where: {
            archivedAt: null,
            OR: [...(email ? [{ email }] : []), ...(phone ? [{ phone }] : [])],
          },
        });
        if (dup) {
          throw new ApiError(409, "duplicate_patient", `A patient matching ${dup.email || dup.phone} already exists (${dup.firstName} ${dup.lastName}).`, {
            existingId: dup.id,
            name: `${dup.firstName} ${dup.lastName}`,
            email: dup.email,
            phone: dup.phone,
          });
        }
      }

      const row = await tx.patient.create({
        data: {
          clinicId,
          firstName: body.firstName.trim(),
          lastName: body.lastName.trim(),
          dob: body.dob,
          email,
          phone,
          gender: body.gender,
          notes: body.notes,
          insurance: body.insurance ? json(normalizePatientInsurance(body.insurance)) : undefined,
        },
      });

      await audit(tx, actor, {
        action: `Created patient ${row.firstName} ${row.lastName}`,
        category: "phi_access",
        target: row.id,
        clinicId,
        after: { id: row.id, firstName: row.firstName, lastName: row.lastName },
      });

      return {
        id: row.id,
        firstName: row.firstName,
        lastName: row.lastName,
        dob: row.dob,
        email: row.email,
        phone: row.phone,
        gender: row.gender,
        notes: row.notes,
        insurance: normalizePatientInsurance(row.insurance),
        createdAt: row.createdAt.toISOString(),
        archivedAt: null,
        visitCount: 0,
      };
    }),
);
