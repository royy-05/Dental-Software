import { NextResponse } from "next/server";
import { handler } from "@/server/http";
import { withTenant } from "@/server/db";
import { audit } from "@/server/audit";
import { toCsv } from "@/lib/csv";

export const GET = handler(
  { summary: "Export active clinic patients as CSV (owner and manager only)", access: { kind: "clinic", permission: "patients:export" } },
  async ({ clinicId, actor }) =>
    withTenant(clinicId, async (tx) => {
      const rows = await tx.patient.findMany({
        where: { archivedAt: null },
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      });
      await audit(tx, actor, {
        action: `Exported ${rows.length} patient records (CSV)`,
        category: "export",
        target: "Patients",
        clinicId,
      });
      const csv = toCsv(
        ["First Name", "Last Name", "DOB", "Email", "Phone", "Gender", "Notes", "Created At"],
        rows.map((p) => [p.firstName, p.lastName, p.dob, p.email, p.phone, p.gender, p.notes, p.createdAt.toISOString()]),
      );
      return new NextResponse(csv, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": 'attachment; filename="clinic-patients.csv"',
        },
      });
    }),
);
