"use client";

import { useState } from "react";
import { z } from "zod";
import { AlertTriangle, CalendarDays, Download, Plus, Search, Trash2, User } from "lucide-react";
import { RequireClinicPermission, useCan } from "@/components/shared/guards";
import { useClinicContext } from "@/components/clinic/shell";
import { usePatient, usePatients, type ClinicPatientItem } from "@/lib/api/clinic";
import { api, ApiClientError, errorMessage } from "@/lib/api/client";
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
import { STATUS_LABELS } from "@/types";

const patientSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(80),
  lastName: z.string().trim().min(1, "Last name is required").max(80),
  email: z.string().trim().toLowerCase().email("Valid email address is required").max(254),
  phone: z.string().trim().min(5, "Phone number is required").max(40),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date of birth (YYYY-MM-DD) is required"),
  gender: z.string().trim().max(40).default(""),
  carrier: z.string().trim().max(120).default(""),
  memberId: z.string().trim().max(80).default(""),
  notes: z.string().trim().max(2000).default(""),
});

type PatientFormState = z.infer<typeof patientSchema>;

const EMPTY_FORM: PatientFormState = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  dob: "",
  gender: "",
  carrier: "",
  memberId: "",
  notes: "",
};

export default function ClinicPatientsPage() {
  return (
    <RequireClinicPermission perm="patients:view">
      <PatientsContent />
    </RequireClinicPermission>
  );
}

function PatientsContent() {
  const { clinicId } = useClinicContext();
  const can = useCan();
  const canEdit = can("patients:edit");
  const canExport = can("patients:export");
  const canDelete = can("patients:delete");

  const [search, setSearch] = useState("");
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const patientsQ = usePatients(search, includeDeleted);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const detailQ = usePatient(selectedId);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ClinicPatientItem | null>(null);
  const [form, setForm] = useState<PatientFormState>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [duplicateConflict, setDuplicateConflict] = useState<string | null>(null);

  const savePatient = useApiMutation(
    async (vars: { data: PatientFormState; allowDuplicate?: boolean }) => {
      const payload = {
        firstName: vars.data.firstName,
        lastName: vars.data.lastName,
        email: vars.data.email,
        phone: vars.data.phone,
        dob: vars.data.dob,
        gender: vars.data.gender,
        notes: vars.data.notes,
        insurance: { carrier: vars.data.carrier, memberId: vars.data.memberId },
        allowDuplicate: !!vars.allowDuplicate,
      };
      if (editing) {
        return api(`/api/clinics/${clinicId}/patients/${editing.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      }
      return api(`/api/clinics/${clinicId}/patients`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    {
      invalidate: [qk.clinicRes(clinicId, "patients"), qk.clinicRes(clinicId, "patient")],
      success: () => (editing ? "Patient updated" : "Patient created"),
      errorToast: false,
      onSuccess: () => {
        setDialogOpen(false);
        setEditing(null);
        setDuplicateConflict(null);
      },
    },
  );

  const deletePatient = useApiMutation(
    (id: string) => api(`/api/clinics/${clinicId}/patients/${id}`, { method: "DELETE" }),
    {
      invalidate: [qk.clinicRes(clinicId, "patients"), qk.clinicRes(clinicId, "patient")],
      success: "Patient archived",
      onSuccess: () => setSelectedId(null),
    },
  );

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setDuplicateConflict(null);
    setDialogOpen(true);
  }

  function openEdit(p: ClinicPatientItem) {
    setEditing(p);
    setForm({
      firstName: p.firstName,
      lastName: p.lastName,
      email: p.email,
      phone: p.phone,
      dob: p.dob,
      gender: p.gender ?? "",
      carrier: p.insurance?.carrier ?? "",
      memberId: p.insurance?.memberId ?? "",
      notes: p.notes ?? "",
    });
    setFieldErrors({});
    setDuplicateConflict(null);
    setDialogOpen(true);
  }

  async function submitForm(allowDuplicate = false) {
    const parsed = patientSchema.safeParse(form);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "");
        if (key && !errs[key]) errs[key] = issue.message;
      }
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    try {
      await savePatient.mutateAsync({ data: parsed.data, allowDuplicate });
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "duplicate_patient") {
        setDuplicateConflict(err.message);
      } else {
        setFieldErrors({ _form: errorMessage(err) });
      }
    }
  }

  const patients = patientsQ.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Patients"
        description="Search clinic patient records, visit history, and insurance details."
        actions={
          <div className="flex flex-wrap gap-2">
            {canExport && clinicId && (
              <Button asChild variant="outline" size="sm">
                <a href={`/api/clinics/${clinicId}/patients/export`}>
                  <Download className="mr-2 h-4 w-4" aria-hidden />
                  Export CSV
                </a>
              </Button>
            )}
            {canEdit && (
              <Button size="sm" className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" onClick={openCreate}>
                <Plus className="mr-2 h-4 w-4" aria-hidden />
                New patient
              </Button>
            )}
          </div>
        }
      />

      <Card className="border-[#E2E5E1]">
        <CardContent className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, email or phone..."
                className="pl-9"
                aria-label="Search patients"
              />
            </div>
            {canDelete && (
              <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeDeleted}
                  onChange={(e) => setIncludeDeleted(e.target.checked)}
                  className="rounded border-input"
                />
                Show archived
              </label>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="border-[#E2E5E1]">
        <CardContent className="p-0">
          {patientsQ.isLoading ? (
            <LoadingState label="Loading patients..." />
          ) : patientsQ.isError ? (
            <ErrorState error={patientsQ.error} onRetry={() => patientsQ.refetch()} />
          ) : patients.length === 0 ? (
            <EmptyState
              icon={User}
              title={search ? "No matching patients" : "No patients yet"}
              description={
                search
                  ? "Try clearing your search filter."
                  : "Create your first patient record or create a manual appointment."
              }
              action={
                canEdit && !search ? (
                  <Button size="sm" variant="outline" onClick={openCreate}>
                    Add first patient
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Patient</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead className="hidden md:table-cell">DOB</TableHead>
                    <TableHead className="hidden md:table-cell">Insurance</TableHead>
                    <TableHead className="text-right">Visits</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {patients.map((p) => (
                    <TableRow
                      key={p.id}
                      className="cursor-pointer hover:bg-muted/40"
                      onClick={() => setSelectedId(p.id)}
                    >
                      <TableCell className="font-medium">
                        {p.firstName} {p.lastName}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{p.email}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{p.phone}</TableCell>
                      <TableCell className="hidden md:table-cell text-sm">{p.dob}</TableCell>
                      <TableCell className="hidden md:table-cell text-sm">
                        {p.insurance?.carrier ? p.insurance.carrier : <span className="text-muted-foreground">Self pay</span>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{p._count?.appointments ?? 0}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Sheet open={!!selectedId} onOpenChange={(v) => !v && setSelectedId(null)}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Patient record</SheetTitle>
            <SheetDescription>Demographics, insurance notes, and appointment history.</SheetDescription>
          </SheetHeader>
          {detailQ.isLoading ? (
            <LoadingState label="Loading patient profile..." />
          ) : detailQ.isError || !detailQ.data ? (
            <ErrorState error={detailQ.error} onRetry={() => detailQ.refetch()} />
          ) : (
            <div className="mt-6 space-y-6">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold">
                    {detailQ.data.firstName} {detailQ.data.lastName}
                  </h2>
                  <p className="text-sm text-muted-foreground">{detailQ.data.email}</p>
                  <p className="text-sm text-muted-foreground">{detailQ.data.phone}</p>
                </div>
                <div className="flex gap-2">
                  {canEdit && (
                    <Button size="sm" variant="outline" onClick={() => openEdit(detailQ.data)}>
                      Edit
                    </Button>
                  )}
                  {canDelete && (
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => deletePatient.mutate(detailQ.data.id)}
                      disabled={deletePatient.isPending}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </Button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-lg border p-3 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Date of birth</p>
                  <p className="font-medium">{detailQ.data.dob}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Gender</p>
                  <p className="font-medium">{detailQ.data.gender || "Not specified"}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Insurance carrier</p>
                  <p className="font-medium">{detailQ.data.insurance?.carrier || "Self pay"}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Member ID</p>
                  <p className="font-medium">{detailQ.data.insurance?.memberId || "-"}</p>
                </div>
              </div>

              {detailQ.data.notes && (
                <div className="rounded-lg border p-3 text-sm">
                  <p className="text-xs font-medium text-muted-foreground mb-1">Clinical / Admin Notes</p>
                  <p className="whitespace-pre-wrap">{detailQ.data.notes}</p>
                </div>
              )}

              <div>
                <h3 className="text-sm font-semibold mb-2 flex items-center gap-1.5">
                  <CalendarDays className="h-4 w-4" aria-hidden />
                  Appointments ({detailQ.data.appointments.length})
                </h3>
                {detailQ.data.appointments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No appointments recorded for this patient yet.</p>
                ) : (
                  <div className="divide-y rounded-lg border">
                    {detailQ.data.appointments.map((a) => (
                      <div key={a.id} className="flex items-center justify-between gap-2 p-3 text-sm">
                        <div>
                          <p className="font-medium">{a.start.replace("T", " at ")}</p>
                          <p className="text-xs text-muted-foreground">
                            Booked {a.bookedBy === "staff" ? "by staff" : "online"}
                          </p>
                        </div>
                        <Badge variant="outline">{STATUS_LABELS[a.status] ?? a.status}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit patient" : "New patient"}</DialogTitle>
            <DialogDescription>
              Phone numbers are stored for clinic records only (SMS messaging is not active).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {fieldErrors._form && (
              <div className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{fieldErrors._form}</div>
            )}
            {duplicateConflict && (
              <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 space-y-2">
                <div className="flex items-center gap-2 font-medium">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Possible duplicate patient
                </div>
                <p>{duplicateConflict}</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => submitForm(true)}
                  disabled={savePatient.isPending}
                >
                  Create separate record anyway
                </Button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="p-fn">First name *</Label>
                <Input id="p-fn" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
                {fieldErrors.firstName && <p className="mt-1 text-xs text-destructive">{fieldErrors.firstName}</p>}
              </div>
              <div>
                <Label htmlFor="p-ln">Last name *</Label>
                <Input id="p-ln" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
                {fieldErrors.lastName && <p className="mt-1 text-xs text-destructive">{fieldErrors.lastName}</p>}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="p-email">Email *</Label>
                <Input id="p-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                {fieldErrors.email && <p className="mt-1 text-xs text-destructive">{fieldErrors.email}</p>}
              </div>
              <div>
                <Label htmlFor="p-phone">Phone *</Label>
                <Input id="p-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                {fieldErrors.phone && <p className="mt-1 text-xs text-destructive">{fieldErrors.phone}</p>}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="p-dob">Date of birth *</Label>
                <Input id="p-dob" type="date" value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} />
                {fieldErrors.dob && <p className="mt-1 text-xs text-destructive">{fieldErrors.dob}</p>}
              </div>
              <div>
                <Label htmlFor="p-gender">Gender</Label>
                <Input id="p-gender" placeholder="Optional" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="p-carrier">Insurance carrier</Label>
                <Input id="p-carrier" placeholder="Self pay if empty" value={form.carrier} onChange={(e) => setForm({ ...form, carrier: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="p-member">Member ID</Label>
                <Input id="p-member" value={form.memberId} onChange={(e) => setForm({ ...form, memberId: e.target.value })} />
              </div>
            </div>

            <div>
              <Label htmlFor="p-notes">Notes</Label>
              <Textarea id="p-notes" rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" onClick={() => submitForm(false)} disabled={savePatient.isPending}>
              {savePatient.isPending ? "Saving..." : editing ? "Save changes" : "Create patient"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
