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
import { BookOpen, ClipboardList, GripVertical, Pencil, Plus, Trash2 } from "lucide-react";
import { RequireClinicPermission } from "@/components/shared/guards";
import { useClinicContext } from "@/components/clinic/shell";
import { useLibraryReasons, useProviders, useReasons } from "@/lib/api/clinic";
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
import type { Reason } from "@/types";

const reasonSchema = z.object({
  name: z.string().trim().min(1, "Reason name is required").max(120),
  description: z.string().trim().max(500).default(""),
  duration: z.coerce.number().int().min(5, "Minimum 5 minutes").max(480),
  price: z.union([z.literal(""), z.coerce.number().int().min(0)]).optional(),
  patientType: z.enum(["both", "new", "existing"]),
  active: z.boolean().default(true),
  providerIds: z.array(z.string()).default([]),
});

type ReasonForm = z.infer<typeof reasonSchema>;

function SortableReasonRow({
  reason,
  providerNames,
  onEdit,
  onDelete,
}: {
  reason: Reason;
  providerNames: string;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: reason.id });
  const style = { transform: CSS.Transform.toString(transform), transition };
  return (
    <div ref={setNodeRef} style={style} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E2E5E1] bg-white p-4">
      <div className="flex items-start gap-3 min-w-0 flex-1">
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Reorder ${reason.name}`}
          className="mt-0.5 cursor-grab text-muted-foreground hover:text-foreground"
        >
          <GripVertical className="h-4 w-4" />
        </button>
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium">{reason.name}</p>
            <Badge variant={reason.active ? "success" : "muted"}>{reason.active ? "Active" : "Inactive"}</Badge>
            <Badge variant="outline">{reason.duration} min</Badge>
            {reason.price !== null && reason.price !== undefined && <Badge variant="secondary">Price: {reason.price}</Badge>}
            <Badge variant="outline" className="capitalize">
              {reason.patientType === "both" ? "New & existing" : `${reason.patientType} patients`}
            </Badge>
          </div>
          {reason.description && <p className="text-sm text-muted-foreground">{reason.description}</p>}
          <p className="text-xs text-muted-foreground">Providers: {providerNames || "None assigned"}</p>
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

export default function ClinicReasonsPage() {
  return (
    <RequireClinicPermission perm="reasons:manage">
      <ReasonsContent />
    </RequireClinicPermission>
  );
}

function ReasonsContent() {
  const { clinicId } = useClinicContext();
  const reasonsQ = useReasons();
  const providersQ = useProviders();
  const libraryQ = useLibraryReasons();

  const [open, setOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [selectedLibraryIds, setSelectedLibraryIds] = useState<string[]>([]);
  const [editing, setEditing] = useState<Reason | null>(null);
  const [form, setForm] = useState<ReasonForm>({
    name: "",
    description: "",
    duration: 30,
    price: "",
    patientType: "both",
    active: true,
    providerIds: [],
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const reorder = useApiMutation(
    (ids: string[]) => api(`/api/clinics/${clinicId}/reasons/reorder`, { method: "PUT", body: JSON.stringify({ ids }) }),
    { invalidate: [qk.clinicRes(clinicId, "reasons")] },
  );

  const saveReason = useApiMutation(
    (payload: {
      name: string;
      description: string;
      duration: number;
      price: number | null;
      patientType: "both" | "new" | "existing";
      active: boolean;
      providerIds: string[];
    }) =>
      editing
        ? api(`/api/clinics/${clinicId}/reasons/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) })
        : api(`/api/clinics/${clinicId}/reasons`, { method: "POST", body: JSON.stringify(payload) }),
    {
      invalidate: [qk.clinicRes(clinicId, "reasons"), qk.clinicRes(clinicId, "overview"), qk.clinicRes(clinicId, "schedule")],
      success: () => (editing ? "Visit reason updated" : "Visit reason created"),
      onSuccess: () => {
        setOpen(false);
        setEditing(null);
      },
    },
  );

  const deleteReason = useApiMutation(
    (id: string) => api(`/api/clinics/${clinicId}/reasons/${id}`, { method: "DELETE" }),
    { invalidate: [qk.clinicRes(clinicId, "reasons"), qk.clinicRes(clinicId, "overview")], success: "Visit reason deleted" },
  );

  const importLibrary = useApiMutation(
    (libraryReasonIds: string[]) =>
      api(`/api/clinics/${clinicId}/reasons/import-library`, { method: "POST", body: JSON.stringify({ libraryReasonIds }) }),
    {
      invalidate: [qk.clinicRes(clinicId, "reasons"), qk.clinicRes(clinicId, "overview")],
      success: "Imported visit reasons from library",
      onSuccess: () => {
        setImportOpen(false);
        setSelectedLibraryIds([]);
      },
    },
  );

  function openNew() {
    setEditing(null);
    setForm({
      name: "",
      description: "",
      duration: 30,
      price: "",
      patientType: "both",
      active: true,
      providerIds: (providersQ.data ?? []).map((p) => p.id),
    });
    setErrors({});
    setOpen(true);
  }

  function openEdit(r: Reason) {
    setEditing(r);
    setForm({
      name: r.name,
      description: r.description ?? "",
      duration: r.duration,
      price: r.price ?? "",
      patientType: r.patientType,
      active: r.active,
      providerIds: r.providerIds,
    });
    setErrors({});
    setOpen(true);
  }

  async function onSubmit() {
    const parsed = reasonSchema.safeParse(form);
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
    try {
      await saveReason.mutateAsync({
        name: parsed.data.name,
        description: parsed.data.description,
        duration: parsed.data.duration,
        price: parsed.data.price === "" || parsed.data.price === undefined ? null : Number(parsed.data.price),
        patientType: parsed.data.patientType,
        active: parsed.data.active,
        providerIds: parsed.data.providerIds,
      });
    } catch (e) {
      setErrors({ _form: errorMessage(e) });
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    const list = reasonsQ.data ?? [];
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = list.findIndex((i) => i.id === active.id);
    const newIndex = list.findIndex((i) => i.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const moved = arrayMove(list, oldIndex, newIndex);
    reorder.mutate(moved.map((m) => m.id));
  }

  if (reasonsQ.isLoading || providersQ.isLoading) return <LoadingState label="Loading visit reasons..." />;
  if (reasonsQ.isError || !reasonsQ.data) return <ErrorState error={reasonsQ.error} onRetry={() => reasonsQ.refetch()} />;

  const list = reasonsQ.data;
  const providers = providersQ.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Visit reasons"
        description="Configure appointment types, durations, optional pricing, and assigned providers."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
              <BookOpen className="mr-2 h-4 w-4" aria-hidden />
              Import from platform library
            </Button>
            <Button size="sm" className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" onClick={openNew}>
              <Plus className="mr-2 h-4 w-4" aria-hidden />
              Add visit reason
            </Button>
          </div>
        }
      />

      {list.length === 0 ? (
        <Card className="border-[#E2E5E1]">
          <CardContent className="p-0">
            <EmptyState
              icon={ClipboardList}
              title="No visit reasons yet"
              description="Add custom visit reasons or import starter items from the platform library."
              action={
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => setImportOpen(true)}>
                    Import from library
                  </Button>
                  <Button size="sm" className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" onClick={openNew}>
                    Add reason
                  </Button>
                </div>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={list.map((r) => r.id)} strategy={verticalListSortingStrategy}>
            <div className="space-y-3">
              {list.map((r) => (
                <SortableReasonRow
                  key={r.id}
                  reason={r}
                  providerNames={r.providerIds
                    .map((id) => providers.find((p) => p.id === id)?.displayName)
                    .filter(Boolean)
                    .join(", ")}
                  onEdit={() => openEdit(r)}
                  onDelete={() => deleteReason.mutate(r.id)}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit visit reason" : "Add visit reason"}</DialogTitle>
            <DialogDescription>Choose duration, patient eligibility, optional price, and providers.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {errors._form && <p className="text-sm text-destructive">{errors._form}</p>}
            <div>
              <Label htmlFor="r-name">Name *</Label>
              <Input id="r-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              {errors.name && <p className="mt-1 text-xs text-destructive">{errors.name}</p>}
            </div>
            <div>
              <Label htmlFor="r-desc">Description</Label>
              <Textarea id="r-desc" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label htmlFor="r-dur">Duration (min) *</Label>
                <Input id="r-dur" type="number" min={5} max={480} value={form.duration} onChange={(e) => setForm({ ...form, duration: Number(e.target.value) })} />
                {errors.duration && <p className="mt-1 text-xs text-destructive">{errors.duration}</p>}
              </div>
              <div>
                <Label htmlFor="r-price">Price (optional)</Label>
                <Input
                  id="r-price"
                  type="number"
                  min={0}
                  placeholder="Optional"
                  value={form.price ?? ""}
                  onChange={(e) => setForm({ ...form, price: e.target.value === "" ? "" : Number(e.target.value) })}
                />
              </div>
              <div>
                <Label htmlFor="r-pt">Patients</Label>
                <select
                  id="r-pt"
                  value={form.patientType}
                  onChange={(e) => setForm({ ...form, patientType: e.target.value as ReasonForm["patientType"] })}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-2 py-1 text-sm"
                >
                  <option value="both">Both</option>
                  <option value="new">New only</option>
                  <option value="existing">Existing only</option>
                </select>
              </div>
            </div>
            <div>
              <Label>Providers offering this visit reason</Label>
              <div className="mt-2 grid grid-cols-2 gap-2 rounded-md border p-3">
                {providers.length === 0 ? (
                  <p className="col-span-2 text-xs text-muted-foreground">Add providers first to assign them here.</p>
                ) : (
                  providers.map((p) => {
                    const checked = form.providerIds.includes(p.id);
                    return (
                      <label key={p.id} className="flex items-center gap-2 text-sm cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              providerIds: e.target.checked
                                ? [...form.providerIds, p.id]
                                : form.providerIds.filter((id) => id !== p.id),
                            })
                          }
                        />
                        <span className="truncate">{p.displayName}</span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
            <div className="flex items-center justify-between rounded-md border px-3 py-2">
              <Label htmlFor="r-active">Active visit reason</Label>
              <Switch id="r-active" checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" onClick={onSubmit} disabled={saveReason.isPending}>
              {saveReason.isPending ? "Saving..." : "Save reason"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Import from platform library</DialogTitle>
            <DialogDescription>Select standardized visit reasons to add to your clinic.</DialogDescription>
          </DialogHeader>
          {libraryQ.isLoading ? (
            <LoadingState label="Loading library..." />
          ) : (libraryQ.data ?? []).length === 0 ? (
            <EmptyState title="Platform library is empty" description="Platform administrators have not added library visit reasons yet." />
          ) : (
            <div className="space-y-2 py-2">
              {(libraryQ.data ?? []).map((item) => {
                const checked = selectedLibraryIds.includes(item.id);
                return (
                  <label key={item.id} className="flex items-start gap-3 rounded-md border p-3 text-sm cursor-pointer hover:bg-muted/40">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={checked}
                      onChange={(e) =>
                        setSelectedLibraryIds((prev) =>
                          e.target.checked ? [...prev, item.id] : prev.filter((id) => id !== item.id),
                        )
                      }
                    />
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <span className="font-medium">{item.name}</span>
                        <Badge variant="outline">{item.duration} min</Badge>
                      </div>
                      {item.description && <p className="text-xs text-muted-foreground mt-0.5">{item.description}</p>}
                    </div>
                  </label>
                );
              })}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
            <Button
              className="bg-[#0D4F4B] hover:bg-[#0B2E2B]"
              disabled={selectedLibraryIds.length === 0 || importLibrary.isPending}
              onClick={() => importLibrary.mutate(selectedLibraryIds)}
            >
              {importLibrary.isPending ? "Importing..." : `Import (${selectedLibraryIds.length})`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
