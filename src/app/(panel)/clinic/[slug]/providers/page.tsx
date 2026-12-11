"use client";

import { useState } from "react";
import { z } from "zod";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Pencil, Plus, Stethoscope, Trash2 } from "lucide-react";
import { RequireClinicPermission } from "@/components/shared/guards";
import { useClinicContext } from "@/components/clinic/shell";
import { useLocations, useProviders, useReasons } from "@/lib/api/clinic";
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { Provider } from "@/types";

const providerSchema = z.object({
  displayName: z.string().trim().min(1, "Display name is required").max(120),
  role: z.enum(["Doctor", "Hygienist", "Assistant"]),
  title: z.string().trim().max(120).default(""),
  specialty: z.string().trim().max(120).default(""),
  photoUrl: z.string().trim().max(2048).default(""),
  bio: z.string().trim().max(2000).default(""),
  languagesText: z.string().trim().max(300).default(""),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Enter a valid hex color").default("#0D4F4B"),
  active: z.boolean().default(true),
  showOnline: z.boolean().default(true),
  locationIds: z.array(z.string()).default([]),
  reasonIds: z.array(z.string()).default([]),
});

type ProviderForm = z.infer<typeof providerSchema>;

const EMPTY_FORM: ProviderForm = {
  displayName: "",
  role: "Doctor",
  title: "",
  specialty: "",
  photoUrl: "",
  bio: "",
  languagesText: "English",
  color: "#0D4F4B",
  active: true,
  showOnline: true,
  locationIds: [],
  reasonIds: [],
};

function SortableProviderCard({
  provider,
  locationNames,
  reasonCount,
  onEdit,
  onDelete,
}: {
  provider: Provider;
  locationNames: string;
  reasonCount: number;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: provider.id });
  const style = { transform: CSS.Transform.toString(transform), transition };
  return (
    <div ref={setNodeRef} style={style} className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#E2E5E1] bg-white p-4">
      <div className="flex items-start gap-3 min-w-0 flex-1">
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Reorder ${provider.displayName}`}
          className="mt-1 cursor-grab text-muted-foreground hover:text-foreground"
        >
          <GripVertical className="h-4 w-4" />
        </button>
        <span
          className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
          style={{ backgroundColor: provider.color || "#0D4F4B" }}
        >
          {provider.displayName
            .split(" ")
            .map((p) => p[0])
            .join("")
            .slice(0, 2)
            .toUpperCase()}
        </span>
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium">{provider.displayName}</p>
            <Badge variant={provider.active ? "success" : "muted"}>{provider.active ? "Active" : "Inactive"}</Badge>
            <Badge variant="outline">{provider.role}</Badge>
            {provider.specialty && <Badge variant="secondary">{provider.specialty}</Badge>}
          </div>
          {provider.title && <p className="text-xs text-muted-foreground">{provider.title}</p>}
          <p className="text-xs text-muted-foreground">
            Locations: {locationNames || "None"} | Visit reasons: {reasonCount}
            {provider.languages?.length ? ` | Languages: ${provider.languages.join(", ")}` : ""}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-1">
        <Button size="sm" variant="outline" onClick={onEdit}>
          <Pencil className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          Edit
        </Button>
        <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={onDelete}>
          <Trash2 className="h-4 w-4" aria-hidden />
        </Button>
      </div>
    </div>
  );
}

export default function ClinicProvidersPage() {
  return (
    <RequireClinicPermission perm="providers:manage">
      <ProvidersContent />
    </RequireClinicPermission>
  );
}

function ProvidersContent() {
  const { clinicId } = useClinicContext();
  const providersQ = useProviders();
  const locationsQ = useLocations();
  const reasonsQ = useReasons();

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Provider | null>(null);
  const [form, setForm] = useState<ProviderForm>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const reorder = useApiMutation(
    (ids: string[]) => api(`/api/clinics/${clinicId}/providers/reorder`, { method: "PUT", body: JSON.stringify({ ids }) }),
    { invalidate: [qk.clinicRes(clinicId, "providers")] },
  );

  const saveProvider = useApiMutation(
    (payload: Record<string, unknown>) =>
      editing
        ? api(`/api/clinics/${clinicId}/providers/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) })
        : api(`/api/clinics/${clinicId}/providers`, { method: "POST", body: JSON.stringify(payload) }),
    {
      invalidate: [qk.clinicRes(clinicId, "providers"), qk.clinicRes(clinicId, "overview"), qk.clinicRes(clinicId, "schedule")],
      success: () => (editing ? "Provider updated" : "Provider added"),
      onSuccess: () => {
        setOpen(false);
        setEditing(null);
      },
    },
  );

  const deleteProvider = useApiMutation(
    (id: string) => api(`/api/clinics/${clinicId}/providers/${id}`, { method: "DELETE" }),
    { invalidate: [qk.clinicRes(clinicId, "providers"), qk.clinicRes(clinicId, "overview")], success: "Provider removed" },
  );

  function openNew() {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      locationIds: (locationsQ.data ?? []).filter((l) => l.active).map((l) => l.id),
      reasonIds: (reasonsQ.data ?? []).map((r) => r.id),
    });
    setErrors({});
    setOpen(true);
  }

  function openEdit(p: Provider) {
    setEditing(p);
    setForm({
      displayName: p.displayName,
      role: p.role,
      title: p.title ?? "",
      specialty: p.specialty ?? "",
      photoUrl: p.photoUrl ?? "",
      bio: p.bio ?? "",
      languagesText: (p.languages ?? []).join(", "),
      color: p.color || "#0D4F4B",
      active: p.active,
      showOnline: p.showOnline,
      locationIds: p.locationIds ?? [],
      reasonIds: p.reasonIds ?? [],
    });
    setErrors({});
    setOpen(true);
  }

  async function onSubmit() {
    const parsed = providerSchema.safeParse(form);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const k = String(issue.path[0] ?? "");
        if (k && !errs[k]) errs[k] = issue.message;
      }
      setErrors(errs);
      return;
    }
    setErrors({});
    const languages = parsed.data.languagesText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      await saveProvider.mutateAsync({
        displayName: parsed.data.displayName,
        role: parsed.data.role,
        title: parsed.data.title,
        specialty: parsed.data.specialty,
        photoUrl: parsed.data.photoUrl || null,
        bio: parsed.data.bio,
        languages,
        color: parsed.data.color,
        active: parsed.data.active,
        showOnline: parsed.data.showOnline,
        locationIds: parsed.data.locationIds,
        reasonIds: parsed.data.reasonIds,
      });
    } catch (e) {
      setErrors({ _form: errorMessage(e) });
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    const list = providersQ.data ?? [];
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = list.findIndex((i) => i.id === active.id);
    const newIndex = list.findIndex((i) => i.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const moved = arrayMove(list, oldIndex, newIndex);
    reorder.mutate(moved.map((m) => m.id));
  }

  if (providersQ.isLoading || locationsQ.isLoading || reasonsQ.isLoading) {
    return <LoadingState label="Loading providers..." />;
  }
  if (providersQ.isError || !providersQ.data) return <ErrorState error={providersQ.error} onRetry={() => providersQ.refetch()} />;

  const list = providersQ.data;
  const locations = locationsQ.data ?? [];
  const reasons = reasonsQ.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Providers"
        description="Manage clinicians, specialties, languages, branch assignments, and display order."
        actions={
          <Button size="sm" className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" onClick={openNew}>
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            Add provider
          </Button>
        }
      />

      {list.length === 0 ? (
        <Card className="border-[#E2E5E1]">
          <CardContent className="p-0">
            <EmptyState
              icon={Stethoscope}
              title="No providers added yet"
              description="Add doctors, hygienists, or clinicians to assign schedules and appointments."
              action={
                <Button size="sm" variant="outline" onClick={openNew}>
                  Add first provider
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={list.map((p) => p.id)} strategy={verticalListSortingStrategy}>
            <div className="space-y-3">
              {list.map((p) => (
                <SortableProviderCard
                  key={p.id}
                  provider={p}
                  locationNames={(p.locationIds ?? [])
                    .map((id) => locations.find((l) => l.id === id)?.name)
                    .filter(Boolean)
                    .join(", ")}
                  reasonCount={(p.reasonIds ?? []).length}
                  onEdit={() => openEdit(p)}
                  onDelete={() => deleteProvider.mutate(p.id)}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit provider" : "Add provider"}</DialogTitle>
            <DialogDescription>Configure clinician profile, locations, and visit reasons.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {errors._form && <p className="text-sm text-destructive">{errors._form}</p>}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="pr-name">Display name *</Label>
                <Input id="pr-name" placeholder="Dr. Amina Al Mansoor" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />
                {errors.displayName && <p className="mt-1 text-xs text-destructive">{errors.displayName}</p>}
              </div>
              <div>
                <Label htmlFor="pr-role">Clinical role *</Label>
                <select
                  id="pr-role"
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value as ProviderForm["role"] })}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                >
                  <option value="Doctor">Doctor</option>
                  <option value="Hygienist">Hygienist</option>
                  <option value="Assistant">Assistant</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="pr-title">Title / credentials</Label>
                <Input id="pr-title" placeholder="DDS, MSc Prosthodontics" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="pr-spec">Specialty</Label>
                <Input id="pr-spec" placeholder="General Dentistry" value={form.specialty} onChange={(e) => setForm({ ...form, specialty: e.target.value })} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="pr-langs">Languages (comma-separated)</Label>
                <Input id="pr-langs" placeholder="English, Arabic" value={form.languagesText} onChange={(e) => setForm({ ...form, languagesText: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="pr-color">Calendar color</Label>
                <Input id="pr-color" type="color" className="h-9 p-1" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} />
              </div>
            </div>

            <div>
              <Label htmlFor="pr-photo">Photo URL</Label>
              <Input id="pr-photo" placeholder="https://..." value={form.photoUrl} onChange={(e) => setForm({ ...form, photoUrl: e.target.value })} />
              <p className="mt-1 text-xs text-muted-foreground">Upload coming later. Enter an external image URL for now.</p>
            </div>

            <div>
              <Label htmlFor="pr-bio">Bio</Label>
              <Textarea id="pr-bio" rows={2} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
            </div>

            <div>
              <Label>Locations</Label>
              <div className="mt-2 grid grid-cols-2 gap-2 rounded-md border p-3">
                {locations.length === 0 ? (
                  <p className="col-span-2 text-xs text-muted-foreground">No locations added yet.</p>
                ) : (
                  locations.map((loc) => (
                    <label key={loc.id} className="flex items-center gap-2 text-sm cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.locationIds.includes(loc.id)}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            locationIds: e.target.checked
                              ? [...form.locationIds, loc.id]
                              : form.locationIds.filter((id) => id !== loc.id),
                          })
                        }
                      />
                      <span className="truncate">{loc.name}</span>
                    </label>
                  ))
                )}
              </div>
            </div>

            <div>
              <Label>Visit reasons handled</Label>
              <div className="mt-2 grid grid-cols-2 gap-2 rounded-md border p-3 max-h-40 overflow-y-auto">
                {reasons.length === 0 ? (
                  <p className="col-span-2 text-xs text-muted-foreground">No visit reasons configured yet.</p>
                ) : (
                  reasons.map((r) => (
                    <label key={r.id} className="flex items-center gap-2 text-sm cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.reasonIds.includes(r.id)}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            reasonIds: e.target.checked
                              ? [...form.reasonIds, r.id]
                              : form.reasonIds.filter((id) => id !== r.id),
                          })
                        }
                      />
                      <span className="truncate">{r.name}</span>
                    </label>
                  ))
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex items-center justify-between rounded-md border px-3 py-2">
                <Label htmlFor="pr-active">Active</Label>
                <Switch id="pr-active" checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} />
              </div>
              <div className="flex items-center justify-between rounded-md border px-3 py-2">
                <Label htmlFor="pr-online">Show in booking flow</Label>
                <Switch id="pr-online" checked={form.showOnline} onCheckedChange={(v) => setForm({ ...form, showOnline: v })} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" onClick={onSubmit} disabled={saveProvider.isPending}>
              {saveProvider.isPending ? "Saving..." : "Save provider"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
