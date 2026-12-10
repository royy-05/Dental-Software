"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Copy, Mail, RotateCcw, Send, Trash2 } from "lucide-react";
import { api } from "@/lib/api/client";
import { qk, useApiMutation, usePlatformCan } from "@/lib/api/session";
import { useAdminClinic, useAdminClinics, useAdminGroups, useAdminPlans } from "@/lib/api/admin";
import { RequirePlatformPermission, ReadOnlyBanner } from "@/components/admin/shell";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export default function AdminClinicDetailPage() {
  return (
    <RequirePlatformPermission perm="clinics:read">
      <ClinicDetailContent />
    </RequirePlatformPermission>
  );
}

function ClinicDetailContent() {
  const { id } = useParams<{ id: string }>();
  const can = usePlatformCan();
  const canWrite = can("clinics:write");
  const canDelete = can("clinics:delete");
  const canBilling = can("billing:write");

  const detailQ = useAdminClinic(id);
  const plansQ = useAdminPlans();
  const groupsQ = useAdminGroups();
  const allClinicsQ = useAdminClinics({ includeDeleted: "false" });

  const [edit, setEdit] = useState({
    name: "",
    slug: "",
    specialty: "dental",
    country: "",
    timeZone: "",
    currency: "",
    phone: "",
    address: "",
    groupId: "",
  });
  const [cloneSourceId, setCloneSourceId] = useState("");
  const [newOwner, setNewOwner] = useState({ name: "", email: "" });

  useEffect(() => {
    if (!detailQ.data?.clinic) return;
    const c = detailQ.data.clinic;
    setEdit({
      name: c.name,
      slug: c.slug,
      specialty: c.specialty,
      country: c.country ?? "",
      timeZone: c.timeZone,
      currency: c.currency ?? "USD",
      phone: c.phone,
      address: c.address,
      groupId: c.groupId ?? "",
    });
  }, [detailQ.data?.clinic]);

  const patchClinic = useApiMutation(
    (payload: Record<string, unknown>) => api(`/api/admin/clinics/${id}`, { method: "PATCH", body: payload }),
    {
      invalidate: [qk.admin("clinic", id), qk.admin("clinics"), qk.admin("overview"), qk.admin("audit")],
      success: "Clinic updated",
    },
  );

  const softDelete = useApiMutation(
    () => api(`/api/admin/clinics/${id}/delete`, { method: "POST" }),
    { invalidate: [qk.admin("clinic", id), qk.admin("clinics"), qk.admin("overview")], success: "Clinic soft deleted (30-day purge timer started)" },
  );

  const restore = useApiMutation(
    () => api(`/api/admin/clinics/${id}/restore`, { method: "POST" }),
    { invalidate: [qk.admin("clinic", id), qk.admin("clinics"), qk.admin("overview")], success: "Clinic restored" },
  );

  const cloneMut = useApiMutation(
    () => api(`/api/admin/clinics/${id}/clone`, { method: "POST", body: { sourceClinicId: cloneSourceId } }),
    { invalidate: [qk.admin("clinic", id), qk.admin("audit")], success: "Settings cloned into clinic" },
  );

  const inviteAction = useApiMutation(
    (body: { action: "send"; ownerName: string; ownerEmail: string } | { action: "resend"; inviteId: string } | { action: "revoke"; inviteId: string }) =>
      api(`/api/admin/clinics/${id}`, { method: "POST", body }),
    {
      invalidate: [qk.admin("clinic", id), qk.admin("clinics"), qk.admin("overview")],
      success: "Owner invite updated",
      onSuccess: () => setNewOwner({ name: "", email: "" }),
    },
  );

  if (detailQ.isLoading) return <LoadingState label="Loading clinic..." />;
  if (detailQ.isError || !detailQ.data) return <ErrorState onRetry={() => detailQ.refetch()} />;

  const { clinic, plan, users, invites, auditTrail } = detailQ.data;
  const plans = plansQ.data ?? [];
  const groups = groupsQ.data ?? [];
  const otherClinics = (allClinicsQ.data?.items ?? []).filter((c) => c.id !== clinic.id);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/clinics" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Back to Clinics
        </Link>
      </div>

      <PageHeader
        title={clinic.name}
        description={`Slug: /${clinic.slug} | Plan: ${plan.name} | Time zone: ${clinic.timeZone}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={clinic.deletedAt ? "danger" : clinic.status === "active" ? "success" : "warning"}>
              {clinic.deletedAt ? "Soft deleted" : clinic.status}
            </Badge>
            {canWrite && !clinic.deletedAt && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => patchClinic.mutate({ status: clinic.status === "suspended" ? "active" : "suspended" })}
                disabled={patchClinic.isPending}
              >
                {clinic.status === "suspended" ? "Reactivate clinic" : "Suspend clinic"}
              </Button>
            )}
            {canDelete &&
              (clinic.deletedAt ? (
                <Button variant="outline" size="sm" onClick={() => restore.mutate()} disabled={restore.isPending}>
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Restore clinic
                </Button>
              ) : (
                <Button variant="destructive" size="sm" onClick={() => softDelete.mutate()} disabled={softDelete.isPending}>
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Soft delete
                </Button>
              ))}
          </div>
        }
      />

      <ReadOnlyBanner perm="clinics:write" />

      {clinic.deletedAt && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-950">
          This clinic was soft-deleted on {clinic.deletedAt.slice(0, 10)} and will be permanently purged after 30 days unless restored.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="text-base">Clinic profile & grouping</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                patchClinic.mutate({ ...edit, groupId: edit.groupId || null });
              }}
              className="grid gap-4 sm:grid-cols-2"
            >
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="cd-name">Name</Label>
                <Input id="cd-name" disabled={!canWrite} value={edit.name} onChange={(e) => setEdit((s) => ({ ...s, name: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cd-slug">Slug</Label>
                <Input id="cd-slug" disabled={!canWrite} value={edit.slug} onChange={(e) => setEdit((s) => ({ ...s, slug: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cd-spec">Specialty</Label>
                <select
                  id="cd-spec"
                  disabled={!canWrite}
                  value={edit.specialty}
                  onChange={(e) => setEdit((s) => ({ ...s, specialty: e.target.value }))}
                  className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                >
                  <option value="dental">Dental</option>
                  <option value="physio">Physiotherapy</option>
                  <option value="dermatology">Dermatology</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cd-country">Country</Label>
                <Input id="cd-country" disabled={!canWrite} value={edit.country} onChange={(e) => setEdit((s) => ({ ...s, country: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cd-currency">Currency</Label>
                <Input id="cd-currency" disabled={!canWrite} value={edit.currency} onChange={(e) => setEdit((s) => ({ ...s, currency: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cd-tz">Time zone</Label>
                <Input id="cd-tz" disabled={!canWrite} value={edit.timeZone} onChange={(e) => setEdit((s) => ({ ...s, timeZone: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cd-phone">Phone</Label>
                <Input id="cd-phone" disabled={!canWrite} value={edit.phone} onChange={(e) => setEdit((s) => ({ ...s, phone: e.target.value }))} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="cd-addr">Address</Label>
                <Input id="cd-addr" disabled={!canWrite} value={edit.address} onChange={(e) => setEdit((s) => ({ ...s, address: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cd-group">Clinic group</Label>
                <select
                  id="cd-group"
                  disabled={!canWrite}
                  value={edit.groupId}
                  onChange={(e) => setEdit((s) => ({ ...s, groupId: e.target.value }))}
                  className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                >
                  <option value="">Independent</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cd-plan">Subscription plan</Label>
                <select
                  id="cd-plan"
                  disabled={!canBilling}
                  value={clinic.planId}
                  onChange={(e) => patchClinic.mutate({ planId: e.target.value })}
                  className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              {canWrite && (
                <div className="sm:col-span-2">
                  <Button type="submit" disabled={patchClinic.isPending}>
                    {patchClinic.isPending ? "Saving..." : "Save changes"}
                  </Button>
                </div>
              )}
            </form>
          </CardContent>
        </Card>

        <div className="space-y-6 lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Copy className="h-4 w-4" aria-hidden /> Clone settings from clinic
              </CardTitle>
              <CardDescription>Copy branding, hours, settings and published booking flow from another clinic.</CardDescription>
            </CardHeader>
            <CardContent className="flex gap-2">
              <select
                aria-label="Source clinic"
                disabled={!canWrite}
                value={cloneSourceId}
                onChange={(e) => setCloneSourceId(e.target.value)}
                className="h-9 flex-1 rounded-md border bg-background px-3 text-sm"
              >
                <option value="">Select source clinic...</option>
                {otherClinics.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <Button disabled={!canWrite || !cloneSourceId || cloneMut.isPending} onClick={() => cloneMut.mutate()}>
                Clone
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Mail className="h-4 w-4" aria-hidden /> Clinic owner invites
              </CardTitle>
              <CardDescription>Resend or revoke pending 7-day setup invitations, or invite a new owner.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {invites.length === 0 ? (
                <p className="text-xs text-muted-foreground">No owner invitations recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {invites.map((inv) => {
                    const pending = !inv.acceptedAt && !inv.revokedAt;
                    return (
                      <div key={inv.id} className="flex items-center justify-between gap-2 rounded-md border p-2.5 text-xs">
                        <div>
                          <p className="font-medium">{inv.name} ({inv.email})</p>
                          <p className="text-muted-foreground">
                            {inv.acceptedAt
                              ? `Accepted ${inv.acceptedAt.slice(0, 10)}`
                              : inv.revokedAt
                                ? `Revoked ${inv.revokedAt.slice(0, 10)}`
                                : `Expires ${inv.expiresAt.slice(0, 10)}`}
                          </p>
                        </div>
                        {canWrite && pending && (
                          <div className="flex gap-1">
                            <Button size="sm" variant="outline" onClick={() => inviteAction.mutate({ action: "resend", inviteId: inv.id })}>
                              Resend
                            </Button>
                            <Button size="sm" variant="ghost" className="text-destructive" onClick={() => inviteAction.mutate({ action: "revoke", inviteId: inv.id })}>
                              Revoke
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {canWrite && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    inviteAction.mutate({ action: "send", ownerName: newOwner.name, ownerEmail: newOwner.email });
                  }}
                  className="grid gap-2 border-t pt-3"
                >
                  <p className="text-xs font-semibold">Send owner invite</p>
                  <Input placeholder="Owner full name" required value={newOwner.name} onChange={(e) => setNewOwner((o) => ({ ...o, name: e.target.value }))} />
                  <Input type="email" placeholder="owner@clinic.com" required value={newOwner.email} onChange={(e) => setNewOwner((o) => ({ ...o, email: e.target.value }))} />
                  <Button type="submit" size="sm" disabled={inviteAction.isPending}>
                    <Send className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Send invite email
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Clinic team members</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {users.length === 0 ? (
              <EmptyState title="No active clinic users yet" description="Once the clinic owner accepts their invite, team accounts appear here." />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Role</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map((u) => (
                    <TableRow key={u.id}>
                      <TableCell className="font-medium">{u.name}</TableCell>
                      <TableCell>{u.email}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{u.role}</Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Clinic audit trail</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {auditTrail.length === 0 ? (
              <EmptyState title="No clinic audit events yet" />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Action</TableHead>
                    <TableHead>By</TableHead>
                    <TableHead>Time</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {auditTrail.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell className="font-medium">{a.action}</TableCell>
                      <TableCell>{a.actorName}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{new Date(a.at).toLocaleString()}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
