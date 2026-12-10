import type { Prisma } from "@prisma/client";
import type { AuditEntry } from "@/types";
import type { Tx } from "./db";

export interface Actor {
  id: string;
  name: string;
  role: AuditEntry["actorRole"];
  ip: string;
  userAgent?: string;
}

export const SYSTEM_ACTOR: Actor = { id: "system", name: "System", role: "system", ip: "internal", userAgent: "worker" };
export const patientActor = (ip: string, name = "Patient (booking widget)"): Actor => ({ id: "patient", name, role: "patient", ip });

export async function audit(
  tx: Tx,
  actor: Actor,
  e: {
    action: string;
    category: AuditEntry["category"];
    target: string;
    clinicId?: string | null;
    details?: string;
    before?: unknown;
    after?: unknown;
  },
) {
  await tx.auditLog.create({
    data: {
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role,
      action: e.action,
      category: e.category,
      target: e.target.slice(0, 500),
      clinicId: e.clinicId ?? null,
      ip: actor.ip,
      userAgent: (actor.userAgent ?? "").slice(0, 256),
      details: e.details?.slice(0, 1000) ?? null,
      before: e.before !== undefined ? (e.before as Prisma.InputJsonValue) : undefined,
      after: e.after !== undefined ? (e.after as Prisma.InputJsonValue) : undefined,
    },
  });
}
