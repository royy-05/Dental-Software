import { addDays, startOfDay } from "date-fns";
import type { Appointment, AppointmentInsurance, AppointmentStatus, BookingRules, Clinic, FlowConfig, Operatory, Provider, Reason, Source, UtmTags } from "@/types";
import { BLOCKING_STATUSES, SLOT_HOLD_MINUTES, availableDays, firstAvailable, getSlotsForDay, isSlotAvailable, type Slot, type SlotContext } from "@/lib/slots";
import { dayKey, fromWall, nowInZone, toWall } from "@/lib/time";
import { zonedWallToUtc } from "@/lib/tz";
import type { Tx } from "../db";
import { audit, type Actor } from "../audit";
import { ApiError, badRequest, conflict, notFound } from "../errors";
import { appointmentInclude, dbToWall, json, operatoryInclude, providerInclude, reasonInclude, toAppointment, toOperatory, toProvider, toReason, wallToDb } from "../mappers";
import { loadClinic } from "./clinic";
import { cancelPendingMessages, queueNotifications, type QueuedJob } from "./notify";
import { defaultFlow } from "@/lib/clinic-defaults";
import { issueManageToken, manageTokenFor, revokeManageTokens } from "../links";
import { emailVerificationValid } from "./verification";

/**
 * Server-side booking engine (step 4). The slot rules themselves live in src/lib/slots.ts (pure, unit tested);
 * this module loads the inputs from the database and makes every write transactional:
 *
 * - `withBookingLock(tx, clinicId)` takes a transaction-scoped advisory lock per clinic, so two requests for the
 *   same slot are serialised: the second one re-checks availability after the first has written its row.
 * - The gist exclusion constraints in the `rls` migration are the backstop if anything bypasses the lock.
 * - Holds (slot_holds) keep a slot for 5 minutes while the patient fills in the form.
 */

export const HOLD_MS = SLOT_HOLD_MINUTES * 60_000;

export async function withBookingLock(tx: Tx, clinicId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"booking:" + clinicId}))`;
}

export async function publishedFlow(tx: Tx, clinicId: string): Promise<FlowConfig | null> {
  const flow = await tx.clinicFlow.findUnique({ where: { clinicId } });
  if (!flow) return null;
  const v = await tx.flowVersion.findUnique({ where: { clinicId_version: { clinicId, version: flow.publishedVersion } } });
  return (v?.config ?? flow.draft) as unknown as FlowConfig;
}

export interface LoadedContext {
  clinic: Clinic;
  reason: Reason;
  providers: Provider[];
  operatories: Operatory[];
  rules: BookingRules;
  ctx: SlotContext;
}

export interface ContextOptions {
  /** Wall-clock day range to load appointments and holds for (inclusive from, exclusive to). */
  from: Date;
  to: Date;
  locationId?: string;
  sessionId?: string;
  providerId?: string;
  staffOverride?: boolean;
  ignoreAppointmentId?: string;
  now?: Date;
}

/** Load everything the slot engine needs for one reason, scoped by RLS to the clinic. */
export async function loadSlotContext(tx: Tx, clinicId: string, reasonId: string, o: ContextOptions): Promise<LoadedContext | null> {
  const [clinic, reasonRow, providerRows, operatoryRows, flowRules, multiHourRows, overrideRows] = await Promise.all([
    loadClinic(tx, clinicId),
    tx.reason.findUnique({ where: { id: reasonId }, include: reasonInclude }),
    tx.provider.findMany({ include: providerInclude, orderBy: { order: "asc" } }),
    tx.operatory.findMany({ include: operatoryInclude, orderBy: { order: "asc" } }),
    publishedFlow(tx, clinicId).then((f) => f?.rules ?? null),
    tx.providerHours.findMany({ where: { enabled: true } }),
    tx.scheduleOverride.findMany({}),
  ]);
  const rules = flowRules ?? defaultFlow((clinic.specialty as "dental" | "physio" | "dermatology") || "dental").rules;
  if (!reasonRow || reasonRow.clinicId !== clinicId) return null;
  const now = o.now ?? new Date();
  const fromDb = wallToDb(toWall(addDays(startOfDay(o.from), -1)));
  const toDb = wallToDb(toWall(addDays(startOfDay(o.to), 2)));
  const [appointments, holds] = await Promise.all([
    tx.appointment.findMany({
      where: { start: { gte: fromDb, lt: toDb }, status: { in: BLOCKING_STATUSES } },
      select: { id: true, start: true, end: true, providerId: true, operatoryId: true, status: true },
    }),
    tx.slotHold.findMany({ where: { expiresAt: { gt: now }, start: { gte: fromDb, lt: toDb } } }),
  ]);
  const reason = toReason(reasonRow);
  const providers = providerRows.map(toProvider);
  const operatories = operatoryRows.map(toOperatory);
  const ctx: SlotContext = {
    reason,
    providers,
    operatories,
    clinicHours: clinic.hours,
    holidays: clinic.holidays,
    blockouts: clinic.blockouts.filter((b) => !clinic.settings.scheduling.blockoutsToSkip.includes(b.id)),
    appointments: appointments.map((a) => ({ id: a.id, start: dbToWall(a.start), end: dbToWall(a.end), providerId: a.providerId, operatoryId: a.operatoryId ?? undefined, status: a.status as AppointmentStatus })),
    holds: holds.map((h) => ({ id: h.id, start: dbToWall(h.start), end: dbToWall(h.end), providerId: h.providerId, operatoryId: h.operatoryId ?? undefined, expiresAt: h.expiresAt.getTime(), sessionId: h.sessionId })),
    rules,
    now: nowInZone(clinic.timeZone, now),
    locationId: o.locationId,
    multiHours: multiHourRows.map((h) => ({ providerId: h.providerId, locationId: h.locationId, weekday: h.weekday, start: h.start, end: h.end })),
    scheduleOverrides: overrideRows.map((ov) => ({
      providerId: ov.providerId,
      locationId: ov.locationId,
      date: ov.date.toISOString().slice(0, 10),
      closed: ov.closed,
      ranges: (ov.ranges as { start: string; end: string }[]) ?? [],
    })),
    sessionId: o.sessionId,
    providerId: o.providerId,
    staffOverride: o.staffOverride,
    ignoreAppointmentId: o.ignoreAppointmentId,
  };
  return { clinic, reason, providers, operatories, rules, ctx };
}

export const slotOut = (s: Slot) => ({ start: toWall(s.start), end: toWall(s.end), providerId: s.providerId, operatoryId: s.operatoryId });

/** Slots for one day (first-available collapsed unless a provider was chosen). */
export async function slotsForDay(tx: Tx, clinicId: string, reasonId: string, day: Date, o: Omit<ContextOptions, "from" | "to">) {
  const loaded = await loadSlotContext(tx, clinicId, reasonId, { ...o, from: day, to: day });
  if (!loaded) return [];
  const all = getSlotsForDay(day, loaded.ctx, (o.now ?? new Date()).getTime());
  return (o.providerId ? all : firstAvailable(all)).map(slotOut);
}

export async function availabilityMap(tx: Tx, clinicId: string, reasonId: string, from: Date, days: number, o: Omit<ContextOptions, "from" | "to">) {
  const loaded = await loadSlotContext(tx, clinicId, reasonId, { ...o, from, to: addDays(from, days) });
  if (!loaded) return {};
  return availableDays(from, days, loaded.ctx, (o.now ?? new Date()).getTime());
}

// ---------------------------------------------------------------- holds

export interface HoldInput {
  reasonId: string;
  locationId?: string;
  start: string; // wall-clock
  providerId: string; // concrete provider id or "any"
  sessionId: string;
  now?: Date;
}

/** Hold a slot for 5 minutes. Supports providerId="any" by assigning the first available eligible provider. */
export async function createHold(tx: Tx, clinicId: string, input: HoldInput) {
  await withBookingLock(tx, clinicId);
  const now = input.now ?? new Date();
  const start = fromWall(input.start);
  await tx.slotHold.deleteMany({ where: { OR: [{ sessionId: input.sessionId }, { expiresAt: { lt: now } }] } });
  const loaded = await loadSlotContext(tx, clinicId, input.reasonId, {
    from: start,
    to: start,
    locationId: input.locationId,
    sessionId: input.sessionId,
    now,
  });
  if (!loaded) throw notFound("Reason");

  let slot: Slot | null = null;
  if (input.providerId === "any") {
    const eligible = loaded.providers.filter(
      (p) =>
        p.active &&
        p.showOnline &&
        loaded.reason.providerIds.includes(p.id) &&
        (!input.locationId || !p.locationIds?.length || p.locationIds.includes(input.locationId)),
    );
    for (const p of eligible) {
      const candidate = isSlotAvailable({ start, providerId: p.id }, loaded.ctx, now.getTime());
      if (candidate) {
        slot = candidate;
        break;
      }
    }
  } else {
    slot = isSlotAvailable({ start, providerId: input.providerId }, loaded.ctx, now.getTime());
  }

  if (!slot) throw conflict("That time is no longer available. Please pick another time.", "slot_taken");
  const expiresAt = new Date(now.getTime() + HOLD_MS);
  const row = await tx.slotHold.create({
    data: {
      clinicId,
      providerId: slot.providerId,
      operatoryId: slot.operatoryId ?? null,
      start: wallToDb(toWall(slot.start)),
      end: wallToDb(toWall(slot.end)),
      expiresAt,
      sessionId: input.sessionId,
    },
  });
  return { id: row.id, expiresAt: expiresAt.getTime(), slot: slotOut(slot) };
}

export async function releaseHold(tx: Tx, holdId: string, sessionId: string) {
  await tx.slotHold.deleteMany({ where: { id: holdId, sessionId } });
}

export async function purgeExpiredHolds(tx: Tx, now = new Date()) {
  const r = await tx.slotHold.deleteMany({ where: { expiresAt: { lt: now } } });
  return r.count;
}

// ---------------------------------------------------------------- bookings

export interface BookingInput {
  reasonId: string;
  providerId: string;
  locationId?: string;
  start: string; // wall-clock
  patientType: "new" | "existing";
  patient: { firstName: string; lastName: string; dob: string; phone: string; email: string; gender?: string; message?: string };
  bookingForSomeoneElse: boolean;
  bookerName?: string;
  insurance: AppointmentInsurance;
  answers: Record<string, string | boolean>;
  files: { name: string; size: number }[];
  notes?: string;
  consentAccepted?: boolean;
  source: Source;
  referrerId?: string;
  referrerDomain?: string;
  utm: UtmTags;
  gclid?: string;
  fbclid?: string;
  smsConsent: boolean;
  consent?: { ip?: string; userAgent?: string };
  bookedBy: "patient" | "staff";
  status?: AppointmentStatus;
  holdId?: string;
  sessionId?: string;
  idempotencyKey?: string;
  now?: Date;
}

export interface BookingResult {
  appointment: Appointment;
  jobs: QueuedJob[];
  idempotencyReused?: boolean;
}

async function upsertPatient(
  tx: Tx,
  clinicId: string,
  p: BookingInput["patient"],
  opts: { unarchive: boolean; staff: boolean; consentAccepted: boolean; ip?: string; now: Date },
) {
  const email = p.email.trim().toLowerCase();
  const lastName = p.lastName.trim();
  const existing = email
    ? await tx.patient.findFirst({ where: { clinicId, email, dob: p.dob } })
    : await tx.patient.findFirst({
        where: { clinicId, dob: p.dob, lastName: { equals: lastName, mode: "insensitive" }, phone: p.phone.trim() },
      });

  const consentPatch = opts.consentAccepted
    ? { consentGiven: true, consentAt: opts.now, consentIp: opts.ip ?? null }
    : {};

  if (existing) {
    const data: Record<string, unknown> = {
      firstName: p.firstName.trim(),
      lastName,
      phone: p.phone.trim() || existing.phone,
      email: email || existing.email,
      ...(p.gender ? { gender: p.gender.trim() } : {}),
      ...consentPatch,
    };
    if (existing.archivedAt && opts.unarchive) data.archivedAt = null;
    return tx.patient.update({ where: { id: existing.id }, data });
  }
  return tx.patient.create({
    data: {
      clinicId,
      firstName: p.firstName.trim(),
      lastName,
      dob: p.dob,
      phone: p.phone.trim(),
      email,
      gender: p.gender?.trim() ?? "",
      ...consentPatch,
      createdAt: opts.now,
    },
  });
}

/**
 * Create an appointment. Runs under the clinic booking lock: checks idempotency, email verification (for online patients),
 * hold/slot validity, patient match by clinicId+email+DOB, single active hashed ManageToken, and emails/reminders.
 */
export async function createBooking(tx: Tx, clinicId: string, input: BookingInput, actor: Actor): Promise<BookingResult> {
  if (input.idempotencyKey) {
    const prior = await tx.appointment.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: appointmentInclude,
    });
    if (prior && prior.clinicId === clinicId) {
      return { appointment: toAppointment(prior), jobs: [], idempotencyReused: true };
    }
  }

  await withBookingLock(tx, clinicId);
  const now = input.now ?? new Date();
  const staff = input.bookedBy === "staff";

  if (!staff) {
    if (!input.consentAccepted) {
      throw badRequest("Please accept the clinic privacy policy before booking.");
    }
    if (!input.sessionId || !input.patient.email.trim()) {
      throw badRequest("Email verification is required before confirming your booking.");
    }
    const verified = await emailVerificationValid(tx, {
      clinicId,
      email: input.patient.email,
      sessionId: input.sessionId,
      now,
    });
    if (!verified) {
      throw new ApiError(403, "verification_required", "Please verify your email address with the 6-digit code first.");
    }
  }

  const activeLocations = await tx.location.findMany({ where: { active: true }, orderBy: { order: "asc" } });
  if (activeLocations.length === 0) {
    throw badRequest("Add at least one active clinic location before creating appointments.");
  }
  const chosenLocation = input.locationId
    ? activeLocations.find((l) => l.id === input.locationId)
    : activeLocations[0];
  if (!chosenLocation) throw badRequest("Selected clinic location is not active.");

  const start = fromWall(input.start);
  const loaded = await loadSlotContext(tx, clinicId, input.reasonId, {
    from: start,
    to: start,
    locationId: chosenLocation.id,
    sessionId: input.sessionId,
    staffOverride: staff,
    now,
  });
  if (!loaded) throw notFound("Reason");
  const { clinic, reason, providers } = loaded;
  if (!staff && (clinic.deletedAt || ["paused", "suspended", "churned"].includes(clinic.status))) {
    throw new ApiError(403, "clinic_unavailable", "Online booking is unavailable for this clinic.");
  }
  if (!staff && input.patientType === "new" && !loaded.rules.acceptingPatients) {
    throw new ApiError(403, "not_accepting", "New patient bookings are currently disabled for this clinic.");
  }
  if (!staff && reason.patientType !== "both" && reason.patientType !== input.patientType) {
    throw badRequest(`This visit reason is only available for ${reason.patientType} patients.`);
  }

  let resolvedProviderId = input.providerId;
  let slot: Slot | null = null;
  if (resolvedProviderId === "any" && input.holdId) {
    const h = loaded.ctx.holds.find((x) => x.id === input.holdId);
    if (h) resolvedProviderId = h.providerId;
  }
  if (resolvedProviderId === "any") {
    const eligible = providers.filter(
      (p) =>
        p.active &&
        (staff || p.showOnline) &&
        reason.providerIds.includes(p.id) &&
        (!p.locationIds?.length || p.locationIds.includes(chosenLocation.id)),
    );
    for (const p of eligible) {
      const candidate = isSlotAvailable({ start, providerId: p.id }, loaded.ctx, now.getTime());
      if (candidate) {
        slot = candidate;
        break;
      }
    }
  } else {
    slot = isSlotAvailable({ start, providerId: resolvedProviderId }, loaded.ctx, now.getTime());
  }

  if (!slot) {
    const holdExpired = input.holdId && !loaded.ctx.holds.some((h) => h.id === input.holdId);
    throw conflict(
      holdExpired
        ? "Your 5 minute hold expired and this time was taken. Please pick another time."
        : "That time is no longer available. Please pick another time.",
      "slot_taken",
    );
  }

  const patient = await upsertPatient(tx, clinicId, input.patient, {
    unarchive: clinic.settings.scheduling.unarchivePatientOnBooking,
    staff,
    consentAccepted: !!input.consentAccepted,
    ip: input.consent?.ip ?? actor.ip,
    now,
  });

  const status: AppointmentStatus = input.status ?? (clinic.settings.confirmation.sendConfirmPrompt ? "pending" : "confirmed");
  const by = staff ? actor.name : "Patient (online)";
  const messageText = input.notes?.trim() || input.patient.message?.trim() || null;

  const appt = await tx.appointment.create({
    data: {
      clinicId,
      locationId: chosenLocation.id,
      patientId: patient.id,
      createdAt: now,
      start: wallToDb(toWall(slot.start)),
      end: wallToDb(toWall(slot.end)),
      reasonId: reason.id,
      providerId: slot.providerId,
      operatoryId: slot.operatoryId ?? null,
      patientType: input.patientType,
      message: messageText,
      bookingForSomeoneElse: input.bookingForSomeoneElse,
      bookerName: input.bookerName?.trim() || null,
      insurance: json(input.insurance),
      answers: json(input.answers),
      files: json(input.files),
      source: input.source,
      referrerId: input.referrerId ?? null,
      referrerDomain: input.referrerDomain ?? null,
      utmSource: input.utm.source ?? null,
      utmMedium: input.utm.medium ?? null,
      utmCampaign: input.utm.campaign ?? null,
      utmTerm: input.utm.term ?? null,
      utmContent: input.utm.content ?? null,
      gclid: input.gclid ?? null,
      fbclid: input.fbclid ?? null,
      idempotencyKey: input.idempotencyKey ?? null,
      consentAt: input.consentAccepted ? now : null,
      status,
      bookedBy: input.bookedBy,
      statusHistory: { create: { clinicId, status, at: now, by } },
      consents: {
        create: {
          clinicId,
          patientId: patient.id,
          kind: "email",
          given: true,
          at: now,
          ip: input.consent?.ip ?? actor.ip,
          userAgent: input.consent?.userAgent ?? null,
          termsVersion: clinic.settings.legal.termsVersion,
        },
      },
    },
    include: appointmentInclude,
  });

  if (input.holdId) await tx.slotHold.deleteMany({ where: { id: input.holdId } });
  else if (input.sessionId) await tx.slotHold.deleteMany({ where: { sessionId: input.sessionId } });

  await tx.notification.create({
    data: {
      clinicId,
      at: now,
      title: staff ? "Staff booking added" : "New online booking",
      body: `${reason.name} on ${toWall(slot.start).replace("T", " at ")}`,
      href: `/clinic/${clinic.slug}/appointments?open=${appt.id}`,
    },
  });
  await audit(tx, actor, {
    action: staff ? "Created manual booking" : "Patient booked online",
    category: "booking",
    target: appt.id,
    clinicId,
    after: {
      start: toWall(slot.start),
      providerId: slot.providerId,
      locationId: chosenLocation.id,
      status,
      source: input.source,
    },
  });

  const endUtc = zonedWallToUtc(dbToWall(appt.end), clinic.timeZone);
  const token = await issueManageToken(tx, { clinicId, appointmentId: appt.id, version: appt.version, endUtc });
  const appointment = toAppointment(appt, token);
  const jobs = await queueNotifications(tx, "booked", {
    clinic,
    appointment,
    reason,
    provider: providers.find((p) => p.id === slot!.providerId),
    locationName: chosenLocation.name,
    byPatient: !staff,
    now,
  });
  return { appointment, jobs };
}

async function loadAppointmentWithContext(tx: Tx, clinicId: string, appointmentId: string) {
  const row = await tx.appointment.findUnique({ where: { id: appointmentId }, include: appointmentInclude });
  if (!row || row.clinicId !== clinicId) throw notFound("Appointment");
  const [clinic, reasonRow, providerRow] = await Promise.all([
    loadClinic(tx, clinicId),
    tx.reason.findUnique({ where: { id: row.reasonId }, include: reasonInclude }),
    tx.provider.findUnique({ where: { id: row.providerId }, include: providerInclude }),
  ]);
  return { row, clinic, reason: reasonRow ? toReason(reasonRow) : undefined, provider: providerRow ? toProvider(providerRow) : undefined };
}

export function tokenFor(clinic: Clinic, row: { id: string; version: number; start: Date }) {
  return manageTokenFor({ id: row.id, version: row.version, startUtc: zonedWallToUtc(dbToWall(row.start), clinic.timeZone) });
}

export interface RescheduleInput {
  start: string;
  providerId: string;
  by: "patient" | "staff";
  now?: Date;
}

export async function rescheduleBooking(tx: Tx, clinicId: string, appointmentId: string, input: RescheduleInput, actor: Actor): Promise<BookingResult> {
  await withBookingLock(tx, clinicId);
  const now = input.now ?? new Date();
  const { row, clinic, reason } = await loadAppointmentWithContext(tx, clinicId, appointmentId);
  if (!reason) throw notFound("Reason");
  const start = fromWall(input.start);
  const staff = input.by === "staff";
  const loaded = await loadSlotContext(tx, clinicId, reason.id, {
    from: start,
    to: start,
    locationId: row.locationId ?? undefined,
    staffOverride: staff,
    ignoreAppointmentId: appointmentId,
    now,
  });
  if (!loaded) throw notFound("Reason");
  const slot = isSlotAvailable({ start, providerId: input.providerId }, loaded.ctx, now.getTime());
  if (!slot) throw conflict("That time is no longer available. Please pick another time.", "slot_taken");
  const prev = dbToWall(row.start);
  const nextStatus: AppointmentStatus = row.status === "cancelled" || row.status === "declined" ? "pending" : (row.status as AppointmentStatus);
  const by = staff ? actor.name : "Patient (reschedule link)";
  const updated = await tx.appointment.update({
    where: { id: appointmentId },
    data: {
      start: wallToDb(toWall(slot.start)),
      end: wallToDb(toWall(slot.end)),
      providerId: slot.providerId,
      operatoryId: slot.operatoryId ?? null,
      status: nextStatus,
      version: { increment: 1 },
      statusHistory: { create: { clinicId, status: nextStatus, at: now, by, note: `Rescheduled from ${prev.replace("T", " ")}` } },
    },
    include: appointmentInclude,
  });
  await cancelPendingMessages(tx, appointmentId, "Appointment was rescheduled");
  await audit(tx, actor, {
    action: "Rescheduled appointment",
    category: "booking",
    target: appointmentId,
    clinicId,
    before: { start: prev, providerId: row.providerId, status: row.status },
    after: { start: toWall(slot.start), providerId: slot.providerId, status: nextStatus },
  });
  const endUtc = zonedWallToUtc(dbToWall(updated.end), clinic.timeZone);
  const token = await issueManageToken(tx, { clinicId, appointmentId: updated.id, version: updated.version, endUtc });
  const appointment = toAppointment(updated, token);
  const provider = loaded.providers.find((p) => p.id === slot.providerId);
  const locRow = updated.locationId ? await tx.location.findUnique({ where: { id: updated.locationId }, select: { name: true } }) : null;
  const jobs = await queueNotifications(tx, "rescheduled", {
    clinic,
    appointment,
    reason,
    provider,
    locationName: locRow?.name,
    byPatient: !staff,
    changeSummary: `Rescheduled from ${prev.replace("T", " ")} to ${toWall(slot.start).replace("T", " ")}`,
    now,
  });
  if (clinic.settings.notifications.remindersEnabled && (nextStatus === "pending" || nextStatus === "unconfirmed" || nextStatus === "confirmed")) {
    jobs.push(...(await queueNotifications(tx, "reminders", { clinic, appointment, reason, provider, locationName: locRow?.name, now })));
  }
  return { appointment, jobs };
}

export interface StatusInput {
  status: AppointmentStatus;
  note?: string;
  declineReason?: string;
  by?: string;
  /** Skip patient messages (used by the SMS "C" confirmation and silent updates). */
  silent?: boolean;
  now?: Date;
}

const ALLOWED: Record<AppointmentStatus, AppointmentStatus[]> = {
  pending: ["confirmed", "cancelled", "declined", "completed", "complete", "no_show"],
  unconfirmed: ["confirmed", "cancelled", "declined", "completed", "complete", "no_show"],
  confirmed: ["cancelled", "completed", "complete", "no_show", "pending", "unconfirmed"],
  completed: ["no_show"],
  complete: ["no_show"],
  no_show: ["completed", "complete"],
  cancelled: [],
  declined: [],
};

export async function setAppointmentStatus(tx: Tx, clinicId: string, appointmentId: string, input: StatusInput, actor: Actor): Promise<BookingResult> {
  const now = input.now ?? new Date();
  const { row, clinic, reason, provider } = await loadAppointmentWithContext(tx, clinicId, appointmentId);
  const from = row.status as AppointmentStatus;
  if (from === input.status) return { appointment: toAppointment(row, tokenFor(clinic, row)), jobs: [] };
  if (!ALLOWED[from].includes(input.status)) throw badRequest(`Cannot change a ${from} appointment to ${input.status}.`);
  if (input.status === "declined" && !input.declineReason?.trim()) throw badRequest("Give a reason for declining.");
  const ending = input.status === "cancelled" || input.status === "declined";
  const reasonNote = input.note?.trim() || input.declineReason?.trim() || null;
  const updated = await tx.appointment.update({
    where: { id: appointmentId },
    data: {
      status: input.status,
      declineReason: input.declineReason?.trim() || row.declineReason,
      cancelReason: input.status === "cancelled" ? reasonNote : row.cancelReason,
      ...(ending ? { version: { increment: 1 } } : {}),
      statusHistory: { create: { clinicId, status: input.status, at: now, by: input.by ?? actor.name, note: reasonNote } },
    },
    include: appointmentInclude,
  });
  if (ending) {
    await cancelPendingMessages(tx, appointmentId, `Appointment was ${input.status}`);
    await revokeManageTokens(tx, appointmentId);
    if (input.status === "cancelled") {
      await tx.notification.create({ data: { clinicId, at: now, title: "Appointment cancelled", body: `${dbToWall(row.start).replace("T", " at ")}`, href: `/clinic/${clinic.slug}/appointments?open=${appointmentId}` } });
    }
  }
  await audit(tx, actor, {
    action: `Set status to ${input.status}`,
    category: "booking",
    target: appointmentId,
    clinicId,
    before: { status: from },
    after: { status: input.status, reason: reasonNote },
  });
  const endUtc = zonedWallToUtc(dbToWall(updated.end), clinic.timeZone);
  const activeToken = ending ? "" : await issueManageToken(tx, { clinicId, appointmentId: updated.id, version: updated.version, endUtc });
  const appointment = toAppointment(updated, activeToken);
  const locRow = updated.locationId ? await tx.location.findUnique({ where: { id: updated.locationId }, select: { name: true } }) : null;
  const byPatient = (input.by ?? "").startsWith("Patient");
  let jobs: QueuedJob[] = [];
  if (!input.silent) {
    if (input.status === "confirmed") {
      const evt = from === "pending" || from === "unconfirmed" ? "approved" : "confirmed";
      jobs = await queueNotifications(tx, evt, { clinic, appointment, reason, provider, locationName: locRow?.name, now });
    } else if (input.status === "cancelled" || input.status === "declined") {
      jobs = await queueNotifications(tx, input.status, {
        clinic,
        appointment,
        reason,
        provider,
        locationName: locRow?.name,
        byPatient,
        changeSummary: input.status === "cancelled" ? "Cancelled by patient" : "Declined",
        now,
      });
    }
  }
  return { appointment, jobs };
}

export async function addNote(tx: Tx, clinicId: string, appointmentId: string, text: string, actor: Actor) {
  const row = await tx.appointment.findUnique({ where: { id: appointmentId }, select: { id: true } });
  if (!row) throw notFound("Appointment");
  await tx.appointmentNote.create({ data: { clinicId, appointmentId, by: actor.name, authorUserId: actor.id === "patient" ? null : actor.id, text: text.trim() } });
}

/** "Resend confirmation" and "Ask to confirm" buttons. */
export async function resendMessages(tx: Tx, clinicId: string, appointmentId: string, event: "resend" | "confirmation_request", actor: Actor): Promise<BookingResult> {
  const { row, clinic, reason, provider } = await loadAppointmentWithContext(tx, clinicId, appointmentId);
  const endUtc = zonedWallToUtc(dbToWall(row.end), clinic.timeZone);
  const token = await issueManageToken(tx, { clinicId, appointmentId: row.id, version: row.version, endUtc });
  const appointment = toAppointment(row, token);
  const locRow = row.locationId ? await tx.location.findUnique({ where: { id: row.locationId }, select: { name: true } }) : null;
  const jobs = await queueNotifications(tx, event, { clinic, appointment, reason, provider, locationName: locRow?.name });
  await audit(tx, actor, { action: event === "resend" ? "Resent confirmation" : "Sent confirmation request", category: "booking", target: appointmentId, clinicId });
  return { appointment, jobs };
}

export { dayKey };
