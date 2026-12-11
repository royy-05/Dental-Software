"use client";

import { useState } from "react";
import { z } from "zod";
import { AlertCircle, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { RequireClinicPermission } from "@/components/shared/guards";
import { useClinicContext } from "@/components/clinic/shell";
import { useLocations } from "@/lib/api/clinic";
import { api, errorMessage } from "@/lib/api/client";
import { qk, useApiMutation } from "@/lib/api/session";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { ClinicLocation } from "@/types";

const locationSchema = z.object({
  name: z.string().trim().min(1, "Location name is required").max(120),
  address: z.string().trim().min(1, "Street address is required").max(300),
  city: z.string().trim().min(1, "City is required").max(80),
  country: z.string().trim().min(1, "Country is required").max(80),
  mapLink: z.string().trim().max(2048).default(""),
  phone: z.string().trim().max(40).default(""),
  email: z.string().trim().max(254).default(""),
  timeZone: z.string().trim().min(3, "Time zone is required").max(60),
  active: z.boolean().default(true),
});

type LocationForm = z.infer<typeof locationSchema>;

const TIME_ZONES = [
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Riyadh",
  "Europe/London",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "UTC",
];

const EMPTY_FORM: LocationForm = {
  name: "",
  address: "",
  city: "",
  country: "United Arab Emirates",
  mapLink: "",
  phone: "",
  email: "",
  timeZone: "Asia/Dubai",
  active: true,
};

export default function ClinicLocationsPage() {
  return (
    <RequireClinicPermission perm="locations:manage">
      <LocationsContent />
    </RequireClinicPermission>
  );
}

function LocationsContent() {
  const { clinicId } = useClinicContext();
  const locationsQ = useLocations();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ClinicLocation | null>(null);
  const [form, setForm] = useState<LocationForm>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const saveLoc = useApiMutation(
    (payload: LocationForm) =>
      editing
        ? api(`/api/clinics/${clinicId}/locations/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) })
        : api(`/api/clinics/${clinicId}/locations`, { method: "POST", body: JSON.stringify(payload) }),
    {
      invalidate: [qk.clinicRes(clinicId, "locations"), qk.clinicRes(clinicId, "overview"), qk.clinicRes(clinicId, "schedule")],
      success: () => (editing ? "Location updated" : "Location added"),
      onSuccess: () => {
        setOpen(false);
        setEditing(null);
      },
    },
  );

  const deleteLoc = useApiMutation(
    (id: string) => api(`/api/clinics/${clinicId}/locations/${id}`, { method: "DELETE" }),
    {
      invalidate: [qk.clinicRes(clinicId, "locations"), qk.clinicRes(clinicId, "overview")],
      success: "Location deleted",
    },
  );

  function openNew() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setErrors({});
    setOpen(true);
  }

  function openEdit(loc: ClinicLocation) {
    setEditing(loc);
    setForm({
      name: loc.name,
      address: loc.address,
      city: loc.city,
      country: loc.country,
      mapLink: loc.mapLink ?? "",
      phone: loc.phone ?? "",
      email: loc.email ?? "",
      timeZone: loc.timeZone,
      active: loc.active,
    });
    setErrors({});
    setOpen(true);
  }

  async function onSubmit() {
    const parsed = locationSchema.safeParse(form);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const k = String(issue.path[0] ?? "");
        if (k && !next[k]) next[k] = issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    try {
      await saveLoc.mutateAsync(parsed.data);
    } catch (e) {
      setErrors({ _form: errorMessage(e) });
    }
  }

  if (locationsQ.isLoading) return <LoadingState label="Loading clinic locations..." />;
  if (locationsQ.isError || !locationsQ.data) return <ErrorState error={locationsQ.error} onRetry={() => locationsQ.refetch()} />;

  const list = locationsQ.data;
  const activeCount = list.filter((l) => l.active).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Locations"
        description="Manage physical clinic branches and their time zones. At least one active location is required for bookings."
        actions={
          <Button size="sm" className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" onClick={openNew}>
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            Add location
          </Button>
        }
      />

      {activeCount === 0 && (
        <div className="flex items-center gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
          <span>At least one active location is required before staff or patients can book appointments.</span>
        </div>
      )}

      {list.length === 0 ? (
        <Card className="border-[#E2E5E1]">
          <CardContent className="p-0">
            <EmptyState
              icon={MapPin}
              title="No locations configured"
              description="Add your clinic's main address and time zone to unlock providers, schedules and appointments."
              action={
                <Button size="sm" variant="outline" onClick={openNew}>
                  Add main location
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {list.map((loc) => (
            <Card key={loc.id} className="border-[#E2E5E1]">
              <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
                <div>
                  <CardTitle className="text-base">{loc.name}</CardTitle>
                  <p className="text-xs text-muted-foreground">{loc.timeZone}</p>
                </div>
                <Badge variant={loc.active ? "success" : "muted"}>{loc.active ? "Active" : "Inactive"}</Badge>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p className="text-muted-foreground">
                  {loc.address}, {loc.city}, {loc.country}
                </p>
                {(loc.phone || loc.email) && (
                  <p className="text-xs text-muted-foreground">
                    {[loc.phone, loc.email].filter(Boolean).join(" | ")}
                  </p>
                )}
                {loc.mapLink && (
                  <a href={loc.mapLink} target="_blank" rel="noreferrer" className="text-xs font-medium text-[#0D4F4B] underline">
                    View map link
                  </a>
                )}
                <div className="flex items-center justify-end gap-2 pt-2 border-t">
                  <Button size="sm" variant="outline" onClick={() => openEdit(loc)}>
                    <Pencil className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    onClick={() => deleteLoc.mutate(loc.id)}
                    disabled={deleteLoc.isPending}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit location" : "Add location"}</DialogTitle>
            <DialogDescription>Set branch address, contact info, and time zone.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {errors._form && <p className="text-sm text-destructive">{errors._form}</p>}
            <div>
              <Label htmlFor="loc-name">Location name *</Label>
              <Input id="loc-name" placeholder="e.g. Jumeirah Main Branch" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              {errors.name && <p className="mt-1 text-xs text-destructive">{errors.name}</p>}
            </div>
            <div>
              <Label htmlFor="loc-addr">Address *</Label>
              <Input id="loc-addr" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
              {errors.address && <p className="mt-1 text-xs text-destructive">{errors.address}</p>}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="loc-city">City *</Label>
                <Input id="loc-city" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
                {errors.city && <p className="mt-1 text-xs text-destructive">{errors.city}</p>}
              </div>
              <div>
                <Label htmlFor="loc-country">Country *</Label>
                <Input id="loc-country" value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} />
                {errors.country && <p className="mt-1 text-xs text-destructive">{errors.country}</p>}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="loc-phone">Phone</Label>
                <Input id="loc-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="loc-email">Email</Label>
                <Input id="loc-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
            </div>
            <div>
              <Label htmlFor="loc-map">Map link (optional)</Label>
              <Input id="loc-map" placeholder="https://maps.google.com/..." value={form.mapLink} onChange={(e) => setForm({ ...form, mapLink: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="loc-tz">Time zone *</Label>
              <select
                id="loc-tz"
                value={form.timeZone}
                onChange={(e) => setForm({ ...form, timeZone: e.target.value })}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
              >
                {TIME_ZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center justify-between rounded-md border px-3 py-2">
              <Label htmlFor="loc-active">Active location</Label>
              <Switch id="loc-active" checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" onClick={onSubmit} disabled={saveLoc.isPending}>
              {saveLoc.isPending ? "Saving..." : "Save location"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
