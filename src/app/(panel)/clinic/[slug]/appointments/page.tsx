"use client";

import { useMemo, useState } from "react";
import { addDays, format, startOfWeek } from "date-fns";
import { z } from "zod";
import { DndContext, useDraggable, useDroppable, type DragEndEvent } from "@dnd-kit/core";
import { CalendarDays, Download, List, Plus, Search, XCircle, CheckCircle2, Clock, UserCheck } from "lucide-react";
import { RequireClinicPermission, useCan } from "@/components/shared/guards";
import { useClinicContext } from "@/components/clinic/shell";
import {
  useAppointment,
  useAppointments,
  useLocations,
  usePatients,
  useProviders,
  useReasons,
  useStaffSlots,
} from "@/lib/api/clinic";
import { api, errorMessage } from "@/lib/api/client";
import { qk, useApiMutation } from "@/lib/api/session";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { SOURCE_LABELS, STATUS_LABELS, type Appointment, type AppointmentStatus } from "@/types";
import { toWall } from "@/lib/time";

const STATUS_BADGE: Record<string, "default" | "success" | "warning" | "danger" | "info" | "muted"> = {
  pending: "warning",
  unconfirmed: "warning",
  confirmed: "success",
  completed: "info",
  complete: "info",
  cancelled: "danger",
  declined: "danger",
  no_show: "muted",
};

const manualSchema = z.object({
  locationId: z.string().min(1, "Location is required"),
  reasonId: z.string().min(1, "Visit reason is required"),
  providerId: z.string().min(1, "Provider is required"),
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Pick an available time slot"),
  firstName: z.string().trim().min(1, "First name is required"),
  lastName: z.string().trim().min(1, "Last name is required"),
  email: z.string().trim().email("Valid email is required"),
  phone: z.string().trim().min(5, "Phone is required"),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "DOB (YYYY-MM-DD) is required"),
  patientType: z.enum(["new", "existing"]).default("new"),
  status: z.enum(["confirmed", "pending"]).default("confirmed"),
});

function DraggableApptChip({ appt, reasonName, onClick }: { appt: Appointment; reasonName: string; onClick: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: appt.id,
    data: { appt },
  });
  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, zIndex: 40 }
    : undefined;
  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      onClick={onClick}
      className={`cursor-grab rounded border border-[#0D4F4B]/30 bg-[#0D4F4B]/10 p-1.5 text-xs transition-shadow hover:shadow ${isDragging ? "opacity-80 ring-2 ring-[#0D4F4B]" : ""}`}
    >
      <p className="font-medium truncate">
        {appt.start.slice(11, 16)} {appt.patient.firstName} {appt.patient.lastName}
      </p>
      <p className="text-[11px] text-muted-foreground truncate">{reasonName}</p>
    </div>
  );
}

function DroppableSlotCell({
  id,
  children,
}: {
  id: string;
  children?: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div
      ref={setNodeRef}
      className={`min-h-[48px] border-t border-l p-1 space-y-1 transition-colors ${isOver ? "bg-emerald-50" : "bg-white"}`}
    >
      {children}
    </div>
  );
}

export default function ClinicAppointmentsPage() {
  return (
    <RequireClinicPermission perm="appointments:view">
      <AppointmentsContent />
    </RequireClinicPermission>
  );
}

function AppointmentsContent() {
  const { clinicId } = useClinicContext();
  const can = useCan();
  const canManage = can("appointments:manage");
  const canExport = can("appointments:export");

  const [view, setView] = useState<"list" | "calendar">("list");
  const [calMode, setCalMode] = useState<"day" | "week">("day");
  const [calDate, setCalDate] = useState(format(new Date(), "yyyy-MM-dd"));

  const [statusFilter, setStatusFilter] = useState("all");
  const [providerFilter, setProviderFilter] = useState("all");
  const [locationFilter, setLocationFilter] = useState("all");
  const [reasonFilter, setReasonFilter] = useState("all");
  const [fromFilter, setFromFilter] = useState("");
  const [toFilter, setToFilter] = useState("");
  const [qFilter, setQFilter] = useState("");

  const locationsQ = useLocations();
  const providersQ = useProviders();
  const reasonsQ = useReasons();
  const patientsQ = usePatients("", false);

  const apptQ = useAppointments({
    from: fromFilter || undefined,
    to: toFilter || undefined,
    status: statusFilter !== "all" ? statusFilter : undefined,
    providerId: providerFilter !== "all" ? providerFilter : undefined,
    locationId: locationFilter !== "all" ? locationFilter : undefined,
    reasonId: reasonFilter !== "all" ? reasonFilter : undefined,
    q: qFilter || undefined,
  });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const detailQ = useAppointment(selectedId);

  const [cancelReason, setCancelReason] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reschedOpen, setReschedOpen] = useState(false);
  const [reschedDate, setReschedDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [reschedProvider, setReschedProvider] = useState("");
  const [reschedSlot, setReschedSlot] = useState("");
  const [noteText, setNoteText] = useState("");

  const [manualOpen, setManualOpen] = useState(false);
  const [mDate, setMDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [mForm, setMForm] = useState({
    locationId: "",
    reasonId: "",
    providerId: "",
    start: "",
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    dob: "",
    patientType: "new" as "new" | "existing",
    status: "confirmed" as "confirmed" | "pending",
  });
  const [mErrors, setMErrors] = useState<Record<string, string>>({});

  const manualSlotsQ = useStaffSlots({
    date: mDate,
    reasonId: mForm.reasonId || undefined,
    providerId: mForm.providerId || undefined,
    locationId: mForm.locationId || undefined,
  });

  const reschedSlotsQ = useStaffSlots({
    date: reschedDate,
    reasonId: detailQ.data?.reasonId,
    providerId: reschedProvider || detailQ.data?.providerId,
    ignoreAppointmentId: selectedId ?? undefined,
  });

  const createManual = useApiMutation(
    (payload: Record<string, unknown>) =>
      api(`/api/clinics/${clinicId}/appointments`, { method: "POST", body: JSON.stringify(payload) }),
    {
      invalidate: [qk.clinicRes(clinicId, "appointments"), qk.clinicRes(clinicId, "overview"), qk.clinicRes(clinicId, "patients")],
      success: "Manual booking created",
      onSuccess: () => setManualOpen(false),
    },
  );

  const updateStatus = useApiMutation(
    (vars: { id: string; status: AppointmentStatus; declineReason?: string }) =>
      api(`/api/clinics/${clinicId}/appointments/${vars.id}/status`, {
        method: "POST",
        body: JSON.stringify({ status: vars.status, declineReason: vars.declineReason }),
      }),
    {
      invalidate: [qk.clinicRes(clinicId, "appointments"), qk.clinicRes(clinicId, "appointment"), qk.clinicRes(clinicId, "overview")],
      success: "Appointment updated",
      onSuccess: () => {
        setCancelOpen(false);
        setCancelReason("");
      },
    },
  );

  const rescheduleMut = useApiMutation(
    (vars: { id: string; start: string; providerId: string }) =>
      api(`/api/clinics/${clinicId}/appointments/${vars.id}/reschedule`, {
        method: "POST",
        body: JSON.stringify({ start: vars.start, providerId: vars.providerId }),
      }),
    {
      invalidate: [qk.clinicRes(clinicId, "appointments"), qk.clinicRes(clinicId, "appointment"), qk.clinicRes(clinicId, "overview")],
      success: "Appointment rescheduled",
      onSuccess: () => setReschedOpen(false),
    },
  );

  const addNoteMut = useApiMutation(
    (vars: { id: string; text: string }) =>
      api(`/api/clinics/${clinicId}/appointments/${vars.id}/notes`, {
        method: "POST",
        body: JSON.stringify({ text: vars.text }),
      }),
    {
      invalidate: [qk.clinicRes(clinicId, "appointment", selectedId)],
      success: "Internal note saved",
      onSuccess: () => setNoteText(""),
    },
  );

  const locations = locationsQ.data ?? [];
  const providers = providersQ.data ?? [];
  const reasons = reasonsQ.data ?? [];
  const patients = patientsQ.data ?? [];
  const appointments = apptQ.data ?? [];

  const providerName = (id: string) => providers.find((p) => p.id === id)?.displayName ?? "Provider";
  const reasonName = (id: string) => reasons.find((r) => r.id === id)?.name ?? "Visit";
  const locationName = (id?: string) => (id ? locations.find((l) => l.id === id)?.name ?? "-" : "-");

  const calDays = useMemo(() => {
    const base = new Date(`${calDate}T00:00:00`);
    if (calMode === "day") return [calDate];
    const start = startOfWeek(base, { weekStartsOn: 1 });
    return Array.from({ length: 7 }, (_, i) => format(addDays(start, i), "yyyy-MM-dd"));
  }, [calDate, calMode]);

  const HOUR_ROWS = ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00"];

  function handleCalendarDragEnd(event: DragEndEvent) {
    if (!canManage || !event.over) return;
    const apptId = String(event.active.id);
    const [targetProviderId, targetDate, targetHour] = String(event.over.id).split("|");
    if (!targetProviderId || !targetDate || !targetHour) return;
    const current = appointments.find((a) => a.id === apptId);
    const nextStart = `${targetDate}T${targetHour}`;
    if (!current || (current.start === nextStart && current.providerId === targetProviderId)) return;
    rescheduleMut.mutate({ id: apptId, start: nextStart, providerId: targetProviderId });
  }

  function openManualModal() {
    setMForm({
      locationId: locations.find((l) => l.active)?.id ?? "",
      reasonId: reasons.find((r) => r.active)?.id ?? "",
      providerId: providers.find((p) => p.active)?.id ?? "",
      start: "",
      firstName: "",
      lastName: "",
      email: "",
      phone: "",
      dob: "",
      patientType: "new",
      status: "confirmed",
    });
    setMErrors({});
    setManualOpen(true);
  }

  async function submitManual() {
    const parsed = manualSchema.safeParse(mForm);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const k = String(issue.path[0] ?? "");
        if (k && !errs[k]) errs[k] = issue.message;
      }
      setMErrors(errs);
      return;
    }
    setMErrors({});
    try {
      await createManual.mutateAsync({
        locationId: parsed.data.locationId,
        reasonId: parsed.data.reasonId,
        providerId: parsed.data.providerId,
        start: parsed.data.start,
        patientType: parsed.data.patientType,
        status: parsed.data.status,
        patient: {
          firstName: parsed.data.firstName,
          lastName: parsed.data.lastName,
          email: parsed.data.email,
          phone: parsed.data.phone,
          dob: parsed.data.dob,
        },
        insurance: { hasInsurance: false },
        bookingForSomeoneElse: false,
        answers: {},
        files: [],
        smsConsent: false,
      });
    } catch (e) {
      setMErrors({ _form: errorMessage(e) });
    }
  }

  const exportQuery = new URLSearchParams(
    Object.entries({
      from: fromFilter,
      to: toFilter,
      status: statusFilter,
      providerId: providerFilter,
      locationId: locationFilter,
      reasonId: reasonFilter,
      q: qFilter,
    }).filter(([, v]) => v && v !== "all") as [string, string][],
  ).toString();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Appointments"
        description="Manage bookings, approvals, rescheduling, and clinical statuses."
        actions={
          <div className="flex flex-wrap gap-2">
            <div className="inline-flex rounded-md border bg-white p-0.5">
              <Button variant={view === "list" ? "secondary" : "ghost"} size="sm" onClick={() => setView("list")}>
                <List className="mr-1.5 h-4 w-4" aria-hidden />
                List
              </Button>
              <Button variant={view === "calendar" ? "secondary" : "ghost"} size="sm" onClick={() => setView("calendar")}>
                <CalendarDays className="mr-1.5 h-4 w-4" aria-hidden />
                Calendar
              </Button>
            </div>
            {canExport && clinicId && (
              <Button asChild variant="outline" size="sm">
                <a href={`/api/clinics/${clinicId}/appointments/export${exportQuery ? `?${exportQuery}` : ""}`}>
                  <Download className="mr-2 h-4 w-4" aria-hidden />
                  Export CSV
                </a>
              </Button>
            )}
            {canManage && (
              <Button size="sm" className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" onClick={openManualModal}>
                <Plus className="mr-2 h-4 w-4" aria-hidden />
                Manual booking
              </Button>
            )}
          </div>
        }
      />

      <Card className="border-[#E2E5E1]">
        <CardContent className="p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search patient name, email, phone..."
              value={qFilter}
              onChange={(e) => setQFilter(e.target.value)}
              className="pl-9"
            />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
            <option value="all">All statuses</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
            <option value="no_show">No show</option>
          </select>
          <select value={providerFilter} onChange={(e) => setProviderFilter(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
            <option value="all">All providers</option>
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.displayName}
              </option>
            ))}
          </select>
          <select value={locationFilter} onChange={(e) => setLocationFilter(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
            <option value="all">All locations</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <select value={reasonFilter} onChange={(e) => setReasonFilter(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
            <option value="all">All reasons</option>
            {reasons.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-2 lg:col-span-2">
            <Input type="date" value={fromFilter} onChange={(e) => setFromFilter(e.target.value)} aria-label="From date" />
            <span className="text-xs text-muted-foreground">to</span>
            <Input type="date" value={toFilter} onChange={(e) => setToFilter(e.target.value)} aria-label="To date" />
          </div>
        </CardContent>
      </Card>

      {apptQ.isLoading ? (
        <LoadingState label="Loading appointments..." />
      ) : apptQ.isError ? (
        <ErrorState error={apptQ.error} onRetry={() => apptQ.refetch()} />
      ) : view === "list" ? (
        <Card className="border-[#E2E5E1]">
          <CardContent className="p-0">
            {appointments.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title="No appointments found"
                description="Create a manual appointment or adjust your filters."
                action={
                  canManage ? (
                    <Button size="sm" variant="outline" onClick={openManualModal}>
                      Create manual booking
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date & time</TableHead>
                      <TableHead>Patient</TableHead>
                      <TableHead className="hidden md:table-cell">Reason</TableHead>
                      <TableHead className="hidden md:table-cell">Provider</TableHead>
                      <TableHead className="hidden lg:table-cell">Location</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {appointments.map((a) => (
                      <TableRow key={a.id} className="cursor-pointer hover:bg-muted/40" onClick={() => setSelectedId(a.id)}>
                        <TableCell className="font-medium whitespace-nowrap">{a.start.replace("T", " at ")}</TableCell>
                        <TableCell>
                          <div>
                            <p className="font-medium">
                              {a.patient.firstName} {a.patient.lastName}
                            </p>
                            <p className="text-xs text-muted-foreground">{a.patient.email}</p>
                          </div>
                        </TableCell>
                        <TableCell className="hidden md:table-cell text-sm">{reasonName(a.reasonId)}</TableCell>
                        <TableCell className="hidden md:table-cell text-sm">{providerName(a.providerId)}</TableCell>
                        <TableCell className="hidden lg:table-cell text-sm">{locationName(a.locationId)}</TableCell>
                        <TableCell>
                          <Badge variant={STATUS_BADGE[a.status] ?? "outline"}>{STATUS_LABELS[a.status] ?? a.status}</Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card className="border-[#E2E5E1]">
          <CardContent className="p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Input type="date" className="w-40" value={calDate} onChange={(e) => setCalDate(e.target.value)} />
                <div className="inline-flex rounded-md border p-0.5">
                  <Button size="sm" variant={calMode === "day" ? "secondary" : "ghost"} onClick={() => setCalMode("day")}>
                    Day
                  </Button>
                  <Button size="sm" variant={calMode === "week" ? "secondary" : "ghost"} onClick={() => setCalMode("week")}>
                    Week
                  </Button>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">Drag an appointment card onto another provider or hour to reschedule.</p>
            </div>

            {providers.length === 0 ? (
              <EmptyState title="No providers configured" description="Add providers to use the calendar view." />
            ) : (
              <DndContext onDragEnd={handleCalendarDragEnd}>
                <div className="overflow-x-auto border rounded-md">
                  <div className="min-w-[700px]">
                    {calDays.map((day) => (
                      <div key={day} className="mb-4 last:mb-0">
                        <div className="bg-muted px-3 py-1.5 text-xs font-semibold">{day}</div>
                        <div className="grid" style={{ gridTemplateColumns: `80px repeat(${providers.length}, minmax(160px, 1fr))` }}>
                          <div className="border-t bg-muted/40 p-2 text-xs font-medium">Time</div>
                          {providers.map((p) => (
                            <div key={p.id} className="border-t border-l bg-muted/40 p-2 text-xs font-medium truncate">
                              {p.displayName}
                            </div>
                          ))}
                          {HOUR_ROWS.map((hr) => (
                            <div key={hr} className="contents">
                              <div className="border-t p-2 text-xs text-muted-foreground">{hr}</div>
                              {providers.map((p) => {
                                const cellId = `${p.id}|${day}|${hr}`;
                                const cellAppts = appointments.filter(
                                  (a) => a.providerId === p.id && a.start.startsWith(`${day}T${hr.slice(0, 2)}`),
                                );
                                return (
                                  <DroppableSlotCell key={cellId} id={cellId}>
                                    {cellAppts.map((a) => (
                                      <DraggableApptChip
                                        key={a.id}
                                        appt={a}
                                        reasonName={reasonName(a.reasonId)}
                                        onClick={() => setSelectedId(a.id)}
                                      />
                                    ))}
                                  </DroppableSlotCell>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </DndContext>
            )}
          </CardContent>
        </Card>
      )}

      <Sheet open={!!selectedId} onOpenChange={(v) => !v && setSelectedId(null)}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Appointment details</SheetTitle>
            <SheetDescription>Update status, reschedule, or add internal staff notes.</SheetDescription>
          </SheetHeader>
          {detailQ.isLoading ? (
            <LoadingState label="Loading appointment..." />
          ) : detailQ.isError || !detailQ.data ? (
            <ErrorState error={detailQ.error} onRetry={() => detailQ.refetch()} />
          ) : (
            <div className="mt-6 space-y-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold">
                    {detailQ.data.patient.firstName} {detailQ.data.patient.lastName}
                  </h2>
                  <p className="text-sm text-muted-foreground">{detailQ.data.patient.email}</p>
                  <p className="text-sm text-muted-foreground">{detailQ.data.patient.phone}</p>
                </div>
                <Badge variant={STATUS_BADGE[detailQ.data.status] ?? "outline"}>
                  {STATUS_LABELS[detailQ.data.status] ?? detailQ.data.status}
                </Badge>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-lg border p-3 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">When</p>
                  <p className="font-medium">{detailQ.data.start.replace("T", " at ")}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Reason</p>
                  <p className="font-medium">{reasonName(detailQ.data.reasonId)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Provider</p>
                  <p className="font-medium">{providerName(detailQ.data.providerId)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Location</p>
                  <p className="font-medium">{locationName(detailQ.data.locationId)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Source</p>
                  <p className="font-medium">{SOURCE_LABELS[detailQ.data.source] ?? detailQ.data.source}</p>
                </div>
                {detailQ.data.referrerDomain && (
                  <div>
                    <p className="text-xs text-muted-foreground">Referrer domain</p>
                    <p className="font-medium truncate">{detailQ.data.referrerDomain}</p>
                  </div>
                )}
                {(detailQ.data.utm?.source || detailQ.data.utm?.medium || detailQ.data.utm?.campaign) && (
                  <div className="col-span-2 pt-1 border-t">
                    <p className="text-xs text-muted-foreground">Campaign tracking</p>
                    <p className="text-xs font-mono">
                      {[
                        detailQ.data.utm?.source ? `utm_source=${detailQ.data.utm.source}` : null,
                        detailQ.data.utm?.medium ? `utm_medium=${detailQ.data.utm.medium}` : null,
                        detailQ.data.utm?.campaign ? `utm_campaign=${detailQ.data.utm.campaign}` : null,
                      ]
                        .filter(Boolean)
                        .join(" | ")}
                    </p>
                  </div>
                )}
              </div>

              {canManage && (
                <div className="flex flex-wrap gap-2">
                  {(detailQ.data.status === "pending" || detailQ.data.status === "unconfirmed") && (
                    <Button
                      size="sm"
                      className="bg-[#0D4F4B] hover:bg-[#0B2E2B]"
                      onClick={() => updateStatus.mutate({ id: detailQ.data.id, status: "confirmed" })}
                    >
                      <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                      Confirm
                    </Button>
                  )}
                  {detailQ.data.status === "confirmed" && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => updateStatus.mutate({ id: detailQ.data.id, status: "completed" })}
                      >
                        <UserCheck className="mr-1.5 h-3.5 w-3.5" />
                        Mark completed
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => updateStatus.mutate({ id: detailQ.data.id, status: "no_show" })}
                      >
                        No show
                      </Button>
                    </>
                  )}
                  {detailQ.data.status !== "cancelled" && detailQ.data.status !== "completed" && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setReschedDate(detailQ.data.start.slice(0, 10));
                          setReschedProvider(detailQ.data.providerId);
                          setReschedSlot("");
                          setReschedOpen(true);
                        }}
                      >
                        <Clock className="mr-1.5 h-3.5 w-3.5" />
                        Reschedule
                      </Button>
                      <Button size="sm" variant="destructive" onClick={() => setCancelOpen(true)}>
                        <XCircle className="mr-1.5 h-3.5 w-3.5" />
                        Cancel
                      </Button>
                    </>
                  )}
                </div>
              )}

              <div>
                <h3 className="text-sm font-semibold mb-2">Internal notes</h3>
                {canManage && (
                  <div className="flex gap-2 mb-3">
                    <Input
                      placeholder="Add clinical or front-desk note..."
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!noteText.trim() || addNoteMut.isPending}
                      onClick={() => addNoteMut.mutate({ id: detailQ.data.id, text: noteText })}
                    >
                      Save
                    </Button>
                  </div>
                )}
                {detailQ.data.notes.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No internal notes yet.</p>
                ) : (
                  <div className="space-y-2">
                    {detailQ.data.notes.map((n) => (
                      <div key={n.id} className="rounded-md border p-2.5 text-sm">
                        <p>{n.text}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{n.by}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel appointment</DialogTitle>
            <DialogDescription>Provide a brief reason for the cancellation email and audit log.</DialogDescription>
          </DialogHeader>
          <Textarea
            rows={3}
            placeholder="Reason for cancellation..."
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>
              Back
            </Button>
            <Button
              variant="destructive"
              disabled={!cancelReason.trim() || updateStatus.isPending || !detailQ.data}
              onClick={() => detailQ.data && updateStatus.mutate({ id: detailQ.data.id, status: "cancelled", declineReason: cancelReason })}
            >
              Confirm cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={reschedOpen} onOpenChange={setReschedOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reschedule appointment</DialogTitle>
            <DialogDescription>Pick a new date, provider, and available slot.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label>Date</Label>
              <Input type="date" value={reschedDate} onChange={(e) => setReschedDate(e.target.value)} />
            </div>
            <div>
              <Label>Provider</Label>
              <select
                value={reschedProvider}
                onChange={(e) => setReschedProvider(e.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>Available slots</Label>
              <div className="mt-1 flex flex-wrap gap-2 max-h-40 overflow-y-auto">
                {(reschedSlotsQ.data ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">No slots available on this date.</p>
                ) : (
                  (reschedSlotsQ.data ?? []).map((s) => {
                    const wall = toWall(s.start);
                    const selected = reschedSlot === wall;
                    return (
                      <Button
                        key={`${s.providerId}-${wall}`}
                        type="button"
                        size="sm"
                        variant={selected ? "default" : "outline"}
                        onClick={() => setReschedSlot(wall)}
                      >
                        {wall.slice(11, 16)}
                      </Button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReschedOpen(false)}>
              Cancel
            </Button>
            <Button
              className="bg-[#0D4F4B] hover:bg-[#0B2E2B]"
              disabled={!reschedSlot || !detailQ.data || rescheduleMut.isPending}
              onClick={() =>
                detailQ.data &&
                rescheduleMut.mutate({ id: detailQ.data.id, start: reschedSlot, providerId: reschedProvider || detailQ.data.providerId })
              }
            >
              Confirm reschedule
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={manualOpen} onOpenChange={setManualOpen}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New manual booking</DialogTitle>
            <DialogDescription>Book a walk-in or phone appointment using the transactional slot engine.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {mErrors._form && <div className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{mErrors._form}</div>}

            {patients.length > 0 && (
              <div>
                <Label>Quick fill from existing patient</Label>
                <select
                  className="mt-1 flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                  defaultValue=""
                  onChange={(e) => {
                    const p = patients.find((x) => x.id === e.target.value);
                    if (!p) return;
                    setMForm((f) => ({
                      ...f,
                      firstName: p.firstName,
                      lastName: p.lastName,
                      email: p.email,
                      phone: p.phone,
                      dob: p.dob,
                      patientType: "existing",
                    }));
                  }}
                >
                  <option value="">Select existing patient (or type new below)</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.firstName} {p.lastName} ({p.email})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Location *</Label>
                <select
                  value={mForm.locationId}
                  onChange={(e) => setMForm({ ...mForm, locationId: e.target.value, start: "" })}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                >
                  <option value="">Choose location</option>
                  {locations.filter((l) => l.active).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
                {mErrors.locationId && <p className="mt-1 text-xs text-destructive">{mErrors.locationId}</p>}
              </div>
              <div>
                <Label>Visit reason *</Label>
                <select
                  value={mForm.reasonId}
                  onChange={(e) => setMForm({ ...mForm, reasonId: e.target.value, start: "" })}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                >
                  <option value="">Choose reason</option>
                  {reasons.filter((r) => r.active).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.duration}m)
                    </option>
                  ))}
                </select>
                {mErrors.reasonId && <p className="mt-1 text-xs text-destructive">{mErrors.reasonId}</p>}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Provider *</Label>
                <select
                  value={mForm.providerId}
                  onChange={(e) => setMForm({ ...mForm, providerId: e.target.value, start: "" })}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                >
                  <option value="">Choose provider</option>
                  {providers.filter((p) => p.active).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.displayName}
                    </option>
                  ))}
                </select>
                {mErrors.providerId && <p className="mt-1 text-xs text-destructive">{mErrors.providerId}</p>}
              </div>
              <div>
                <Label>Date *</Label>
                <Input type="date" value={mDate} onChange={(e) => setMDate(e.target.value)} />
              </div>
            </div>

            <div>
              <Label>Available slots *</Label>
              <div className="mt-1 flex flex-wrap gap-2 max-h-32 overflow-y-auto rounded-md border p-2">
                {(manualSlotsQ.data ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">No available slots for this combination.</p>
                ) : (
                  (manualSlotsQ.data ?? []).map((s) => {
                    const wall = toWall(s.start);
                    return (
                      <Button
                        key={`${s.providerId}-${wall}`}
                        type="button"
                        size="sm"
                        variant={mForm.start === wall ? "default" : "outline"}
                        onClick={() => setMForm({ ...mForm, start: wall })}
                      >
                        {wall.slice(11, 16)}
                      </Button>
                    );
                  })
                )}
              </div>
              {mErrors.start && <p className="mt-1 text-xs text-destructive">{mErrors.start}</p>}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>First name *</Label>
                <Input value={mForm.firstName} onChange={(e) => setMForm({ ...mForm, firstName: e.target.value })} />
                {mErrors.firstName && <p className="mt-1 text-xs text-destructive">{mErrors.firstName}</p>}
              </div>
              <div>
                <Label>Last name *</Label>
                <Input value={mForm.lastName} onChange={(e) => setMForm({ ...mForm, lastName: e.target.value })} />
                {mErrors.lastName && <p className="mt-1 text-xs text-destructive">{mErrors.lastName}</p>}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label>Email *</Label>
                <Input type="email" value={mForm.email} onChange={(e) => setMForm({ ...mForm, email: e.target.value })} />
                {mErrors.email && <p className="mt-1 text-xs text-destructive">{mErrors.email}</p>}
              </div>
              <div>
                <Label>Phone *</Label>
                <Input value={mForm.phone} onChange={(e) => setMForm({ ...mForm, phone: e.target.value })} />
                {mErrors.phone && <p className="mt-1 text-xs text-destructive">{mErrors.phone}</p>}
              </div>
              <div>
                <Label>DOB *</Label>
                <Input type="date" value={mForm.dob} onChange={(e) => setMForm({ ...mForm, dob: e.target.value })} />
                {mErrors.dob && <p className="mt-1 text-xs text-destructive">{mErrors.dob}</p>}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setManualOpen(false)}>
              Cancel
            </Button>
            <Button className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" onClick={submitManual} disabled={createManual.isPending}>
              {createManual.isPending ? "Creating..." : "Create appointment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
