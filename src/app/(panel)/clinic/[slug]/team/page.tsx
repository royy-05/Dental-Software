"use client";

import { useState } from "react";
import { z } from "zod";
import { KeyRound, Mail, Plus, RefreshCw, ShieldOff, Trash2, UserCog } from "lucide-react";
import { RequireClinicPermission, useCan } from "@/components/shared/guards";
import { useClinicContext } from "@/components/clinic/shell";
import { useClinicTeam } from "@/lib/api/clinic";
import { api, errorMessage } from "@/lib/api/client";
import { qk, useApiMutation, useMe } from "@/lib/api/session";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ROLE_LABELS, type Role } from "@/types";

const inviteSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  email: z.string().trim().toLowerCase().email("Valid email address is required").max(254),
  role: z.enum(["clinic_owner", "clinic_manager", "front_desk"]),
});

export default function ClinicTeamPage() {
  return (
    <RequireClinicPermission perm="users:manage">
      <TeamContent />
    </RequireClinicPermission>
  );
}

function TeamContent() {
  const { clinicId } = useClinicContext();
  const me = useMe().data;
  const can = useCan();
  const isOwner = can("users:remove_owner");

  const teamQ = useClinicTeam();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [form, setForm] = useState<{ name: string; email: string; role: "clinic_owner" | "clinic_manager" | "front_desk" }>({
    name: "",
    email: "",
    role: "front_desk",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const sendInvite = useApiMutation(
    (payload: { name: string; email: string; role: string }) =>
      api(`/api/clinics/${clinicId}/users`, { method: "POST", body: JSON.stringify(payload) }),
    {
      invalidate: [qk.clinicRes(clinicId, "users"), qk.clinicRes(clinicId, "overview")],
      success: "Team invitation queued",
      onSuccess: () => {
        setInviteOpen(false);
        setForm({ name: "", email: "", role: "front_desk" });
      },
    },
  );

  const patchMember = useApiMutation(
    (vars: { userId: string; role?: Role; active?: boolean }) =>
      api(`/api/clinics/${clinicId}/users/${vars.userId}`, {
        method: "PATCH",
        body: JSON.stringify({ role: vars.role, active: vars.active }),
      }),
    { invalidate: [qk.clinicRes(clinicId, "users")], success: "Team member updated" },
  );

  const removeMember = useApiMutation(
    (userId: string) => api(`/api/clinics/${clinicId}/users/${userId}`, { method: "DELETE" }),
    { invalidate: [qk.clinicRes(clinicId, "users")], success: "Team member removed from clinic" },
  );

  const reset2fa = useApiMutation(
    (userId: string) => api(`/api/clinics/${clinicId}/users/${userId}/reset-2fa`, { method: "POST" }),
    { invalidate: [qk.clinicRes(clinicId, "users")], success: "Member 2FA reset (re-setup required on next sign-in)" },
  );

  const resendInvite = useApiMutation(
    (inviteId: string) => api(`/api/clinics/${clinicId}/invites/${inviteId}`, { method: "POST" }),
    { invalidate: [qk.clinicRes(clinicId, "users")], success: "Invite email re-sent" },
  );

  const revokeInvite = useApiMutation(
    (inviteId: string) => api(`/api/clinics/${clinicId}/invites/${inviteId}`, { method: "DELETE" }),
    { invalidate: [qk.clinicRes(clinicId, "users")], success: "Invitation revoked" },
  );

  async function onInviteSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = inviteSchema.safeParse(form);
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
      await sendInvite.mutateAsync(parsed.data);
    } catch (err) {
      setErrors({ _form: errorMessage(err) });
    }
  }

  if (teamQ.isLoading) return <LoadingState label="Loading clinic team..." />;
  if (teamQ.isError || !teamQ.data) return <ErrorState error={teamQ.error} onRetry={() => teamQ.refetch()} />;

  const { members, invites } = teamQ.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team"
        description="Manage clinic staff roles, 2FA security, and 7-day email invitations."
        actions={
          <Button size="sm" className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" onClick={() => setInviteOpen(true)}>
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            Invite member
          </Button>
        }
      />

      <Card className="border-[#E2E5E1]">
        <CardHeader>
          <CardTitle className="text-base">Clinic members ({members.length})</CardTitle>
          <CardDescription>At least one active Clinic Owner must remain on the clinic at all times.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {members.length === 0 ? (
            <EmptyState icon={UserCog} title="No team members" description="Invite your clinic staff by email." />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden md:table-cell">Last login</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {members.map((m) => {
                    const isSelf = m.id === me?.user.id;
                    const memberActive = m.membershipStatus ? m.membershipStatus === "active" : m.active;
                    const activeOwnerCount = members.filter(
                      (x) => x.role === "clinic_owner" && (x.membershipStatus ? x.membershipStatus === "active" : x.active) && x.active,
                    ).length;
                    const isLastActiveOwner = m.role === "clinic_owner" && memberActive && m.active && activeOwnerCount <= 1;
                    const disableRoleEdit = isSelf || isLastActiveOwner || (m.role === "clinic_owner" && !isOwner);
                    return (
                      <TableRow key={m.id}>
                        <TableCell>
                          <div>
                            <p className="font-medium">
                              {m.name} {isSelf && <span className="text-xs text-muted-foreground">(you)</span>}
                            </p>
                            <p className="text-xs text-muted-foreground">{m.email}</p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <select
                            disabled={disableRoleEdit || patchMember.isPending}
                            value={m.role}
                            onChange={(e) => patchMember.mutate({ userId: m.id, role: e.target.value as Role })}
                            className="h-8 rounded-md border border-input bg-background px-2 text-xs disabled:opacity-60"
                            aria-label={`Role for ${m.name}`}
                            title={isLastActiveOwner ? "Last active owner cannot be demoted" : undefined}
                          >
                            {isOwner && <option value="clinic_owner">Clinic Owner</option>}
                            {m.role === "clinic_owner" && !isOwner && <option value="clinic_owner">Clinic Owner</option>}
                            <option value="clinic_manager">Clinic Manager</option>
                            <option value="front_desk">Front Desk</option>
                          </select>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            <Badge variant={memberActive ? "success" : "muted"}>
                              {memberActive ? "Active" : "Deactivated"}
                            </Badge>
                            <Badge variant={m.twoFactor ? "outline" : "warning"}>
                              {m.twoFactor ? "2FA on" : "2FA pending"}
                            </Badge>
                            {isLastActiveOwner && <Badge variant="secondary">Last active owner</Badge>}
                          </div>
                        </TableCell>
                        <TableCell className="hidden md:table-cell text-xs text-muted-foreground">
                          {m.lastLoginAt ? new Date(m.lastLoginAt).toLocaleString() : "Never signed in"}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1.5">
                            {isOwner && !isSelf && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => reset2fa.mutate(m.id)}
                                disabled={reset2fa.isPending}
                                title="Requires owner re-authentication"
                              >
                                <KeyRound className="mr-1 h-3.5 w-3.5" />
                                Reset 2FA
                              </Button>
                            )}
                            {!isSelf && (isOwner || m.role !== "clinic_owner") && (
                              <>
                                <Button
                                  size="sm"
                                  variant={memberActive ? "ghost" : "outline"}
                                  className={memberActive ? "text-destructive hover:text-destructive" : ""}
                                  onClick={() => patchMember.mutate({ userId: m.id, active: !memberActive })}
                                  disabled={patchMember.isPending || isLastActiveOwner}
                                  title={isLastActiveOwner ? "Last active owner cannot be deactivated" : undefined}
                                >
                                  <ShieldOff className="mr-1 h-3.5 w-3.5" />
                                  {memberActive ? "Deactivate" : "Reactivate"}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="text-destructive hover:text-destructive"
                                  onClick={() => removeMember.mutate(m.id)}
                                  disabled={removeMember.isPending || isLastActiveOwner}
                                  title={isLastActiveOwner ? "Last active owner cannot be removed" : "Remove from clinic"}
                                  aria-label={`Remove ${m.name}`}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border-[#E2E5E1]">
        <CardHeader>
          <CardTitle className="text-base">Pending invitations ({invites.length})</CardTitle>
          <CardDescription>Links expire 7 days after sending and require forced 2FA setup on activation.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {invites.length === 0 ? (
            <EmptyState icon={Mail} title="No pending invitations" description="New team invitations appear here until accepted or revoked." />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Invitee</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Expires</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invites.map((inv) => (
                    <TableRow key={inv.id}>
                      <TableCell>
                        <p className="font-medium">{inv.name || inv.email}</p>
                        <p className="text-xs text-muted-foreground">{inv.email}</p>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{ROLE_LABELS[inv.role] ?? inv.role}</Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {new Date(inv.expiresAt).toLocaleString()}
                        {inv.expired && <Badge variant="danger" className="ml-2">Expired</Badge>}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1.5">
                          <Button size="sm" variant="outline" onClick={() => resendInvite.mutate(inv.id)} disabled={resendInvite.isPending}>
                            <RefreshCw className="mr-1 h-3.5 w-3.5" />
                            Resend
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-destructive"
                            onClick={() => revokeInvite.mutate(inv.id)}
                            disabled={revokeInvite.isPending}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Invite team member</DialogTitle>
            <DialogDescription>Send a 7-day single-use invite link by email.</DialogDescription>
          </DialogHeader>
          <form onSubmit={onInviteSubmit} className="space-y-4 py-2">
            {errors._form && <p className="text-sm text-destructive">{errors._form}</p>}
            <div>
              <Label htmlFor="inv-name">Full name *</Label>
              <Input id="inv-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              {errors.name && <p className="mt-1 text-xs text-destructive">{errors.name}</p>}
            </div>
            <div>
              <Label htmlFor="inv-email">Email address *</Label>
              <Input id="inv-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              {errors.email && <p className="mt-1 text-xs text-destructive">{errors.email}</p>}
            </div>
            <div>
              <Label htmlFor="inv-role">Role *</Label>
              <select
                id="inv-role"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as typeof form.role })}
                className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
              >
                <option value="front_desk">Front Desk (Appointments & Patients)</option>
                <option value="clinic_manager">Clinic Manager (Operations & Team)</option>
                {isOwner && <option value="clinic_owner">Clinic Owner (Full access & Billing)</option>}
              </select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" disabled={sendInvite.isPending}>
                {sendInvite.isPending ? "Sending..." : "Send invitation"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
