"use client";

import { useState } from "react";
import { FolderTree, Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/api/client";
import { qk, useApiMutation } from "@/lib/api/session";
import { useAdminClinics, useAdminGroups } from "@/lib/api/admin";
import { RequirePlatformPermission } from "@/components/admin/shell";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function AdminGroupsPage() {
  return (
    <RequirePlatformPermission perm="groups:write">
      <GroupsContent />
    </RequirePlatformPermission>
  );
}

function GroupsContent() {
  const groupsQ = useAdminGroups();
  const clinicsQ = useAdminClinics({ includeDeleted: "false" });

  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [clinicIds, setClinicIds] = useState<string[]>([]);

  const saveMut = useApiMutation(
    () =>
      editingId
        ? api(`/api/admin/groups/${editingId}`, { method: "PATCH", body: { name, contactEmail, contactPhone, clinicIds } })
        : api("/api/admin/groups", { method: "POST", body: { name, contactEmail, contactPhone, clinicIds } }),
    {
      invalidate: [qk.admin("groups"), qk.admin("clinics")],
      success: editingId ? "Group updated" : "Group created",
      onSuccess: () => setOpen(false),
    },
  );

  const deleteMut = useApiMutation(
    (id: string) => api(`/api/admin/groups/${id}`, { method: "DELETE" }),
    { invalidate: [qk.admin("groups"), qk.admin("clinics")], success: "Group removed" },
  );

  if (groupsQ.isLoading || clinicsQ.isLoading) return <LoadingState label="Loading clinic groups..." />;
  if (groupsQ.isError || !groupsQ.data) return <ErrorState onRetry={() => groupsQ.refetch()} />;

  const groups = groupsQ.data;
  const clinics = clinicsQ.data?.items ?? [];

  const startCreate = () => {
    setEditingId(null);
    setName("");
    setContactEmail("");
    setContactPhone("");
    setClinicIds([]);
    setOpen(true);
  };

  const startEdit = (g: (typeof groups)[number]) => {
    setEditingId(g.id);
    setName(g.name);
    setContactEmail(g.contactEmail ?? "");
    setContactPhone(g.contactPhone ?? "");
    setClinicIds(g.clinicIds ?? []);
    setOpen(true);
  };

  const toggleClinic = (cid: string, checked: boolean) => {
    setClinicIds((prev) => (checked ? [...new Set([...prev, cid])] : prev.filter((x) => x !== cid)));
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clinic groups"
        description="Manage multi-location dental, physio and dermatology chains under unified contacts."
        actions={
          <Button size="sm" onClick={startCreate}>
            <Plus className="mr-1.5 h-4 w-4" aria-hidden /> New group
          </Button>
        }
      />

      {groups.length === 0 ? (
        <Card>
          <CardContent className="p-0">
            <EmptyState
              icon={FolderTree}
              title="No clinic groups yet"
              description="Group multi-branch clinics together with a group owner contact."
              action={
                <Button size="sm" onClick={startCreate}>
                  <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Create clinic group
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {groups.map((g) => (
            <Card key={g.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-2">
                <div>
                  <CardTitle className="text-base">{g.name}</CardTitle>
                  <CardDescription>
                    {g.contactEmail || "No contact email"}
                    {g.contactPhone ? ` | ${g.contactPhone}` : ""}
                  </CardDescription>
                </div>
                <Badge variant="info">{g.clinicIds.length} clinic(s)</Badge>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-1.5">
                  {g.clinicIds.length === 0 ? (
                    <span className="text-xs text-muted-foreground">No clinics assigned to this group yet.</span>
                  ) : (
                    g.clinicIds.map((cid) => {
                      const match = clinics.find((c) => c.id === cid);
                      return (
                        <Badge key={cid} variant="outline">
                          {match?.name ?? cid}
                        </Badge>
                      );
                    })
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="outline" onClick={() => startEdit(g)}>
                    Edit group & clinics
                  </Button>
                  <Button size="sm" variant="ghost" className="text-destructive" onClick={() => deleteMut.mutate(g.id)}>
                    <Trash2 className="mr-1 h-3.5 w-3.5" aria-hidden /> Delete
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit clinic group" : "Create clinic group"}</DialogTitle>
            <DialogDescription>Set chain details and select which registered clinics belong to this group.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveMut.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="grp-name">Group name</Label>
              <Input id="grp-name" required value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="grp-email">Owner contact email</Label>
                <Input id="grp-email" type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="grp-phone">Owner contact phone</Label>
                <Input id="grp-phone" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Clinics in group</Label>
              {clinics.length === 0 ? (
                <p className="text-xs text-muted-foreground">No clinics registered yet.</p>
              ) : (
                <div className="max-h-44 space-y-2 overflow-y-auto rounded-md border p-3">
                  {clinics.map((c) => (
                    <label key={c.id} className="flex cursor-pointer items-center gap-2.5 text-sm">
                      <Checkbox checked={clinicIds.includes(c.id)} onCheckedChange={(v) => toggleClinic(c.id, Boolean(v))} />
                      <span>{c.name}</span>
                      <span className="ml-auto font-mono text-xs text-muted-foreground">/{c.slug}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveMut.isPending}>
                {saveMut.isPending ? "Saving..." : "Save group"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
