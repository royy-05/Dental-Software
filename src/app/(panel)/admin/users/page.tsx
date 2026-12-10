"use client";

import { useState } from "react";
import { Check, KeyRound, LockOpen, Plus, ShieldCheck, Unlock } from "lucide-react";
import { api } from "@/lib/api/client";
import { qk, useApiMutation, useMe, usePlatformCan } from "@/lib/api/session";
import { useAdminUsers } from "@/lib/api/admin";
import { ROLE_LABELS, type Role } from "@/types";
import { RequirePlatformPermission, ReadOnlyBanner } from "@/components/admin/shell";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function AdminUsersPage() {
  return (
    <RequirePlatformPermission perm="users:read">
      <UsersContent />
    </RequirePlatformPermission>
  );
}

function UsersContent() {
  const me = useMe().data;
  const canWrite = usePlatformCan()("users:write");
  const q = useAdminUsers();

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({ name: "", email: "", role: "support_agent" as "super_admin" | "support_agent" | "billing_admin" });

  const inviteMut = useApiMutation(() => api("/api/admin/users", { method: "POST", body: inviteForm }), {
    invalidate: [qk.admin("users"), qk.admin("overview"), qk.admin("audit")],
    success: "Platform invitation email queued",
    onSuccess: () => {
      setInviteOpen(false);
      setInviteForm({ name: "", email: "", role: "support_agent" });
    },
  });

  const updateUser = useApiMutation(
    ({ id, data }: { id: string; data: { platformRole?: string; active?: boolean } }) =>
      api(`/api/admin/users/${id}`, { method: "PATCH", body: data }),
    { invalidate: [qk.admin("users"), qk.admin("audit")], success: "Platform user updated" },
  );

  const unlockUser = useApiMutation(
    (id: string) => api(`/api/admin/users/${id}/unlock`, { method: "POST" }),
    { invalidate: [qk.admin("users"), qk.admin("audit")], success: "Account unlocked" },
  );

  const resetTwoFactor = useApiMutation(
    (id: string) => api(`/api/admin/users/${id}/reset-2fa`, { method: "POST" }),
    { invalidate: [qk.admin("users"), qk.admin("audit")], success: "2FA reset and user notified to re-enroll" },
  );

  const sendPwReset = useApiMutation(
    (id: string) => api(`/api/admin/users/${id}/reset-password`, { method: "POST" }),
    { invalidate: [qk.admin("audit")], success: "Password reset email queued" },
  );

  const resendInvite = useApiMutation(
    (id: string) => api(`/api/admin/invites/${id}`, { method: "POST" }),
    { invalidate: [qk.admin("users"), qk.admin("audit")], success: "Invite resent" },
  );

  const revokeInvite = useApiMutation(
    (id: string) => api(`/api/admin/invites/${id}`, { method: "DELETE" }),
    { invalidate: [qk.admin("users"), qk.admin("audit")], success: "Invite revoked" },
  );

  if (q.isLoading) return <LoadingState label="Loading platform team..." />;
  if (q.isError || !q.data) return <ErrorState onRetry={() => q.refetch()} />;

  const { users, invites, matrix } = q.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform users & roles"
        description="Manage platform administrators, support agents and billing admins, pending invites and role permissions."
        actions={
          canWrite ? (
            <Button size="sm" onClick={() => setInviteOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Invite platform user
            </Button>
          ) : undefined
        }
      />

      <ReadOnlyBanner perm="users:write" />

      <Tabs defaultValue="team">
        <TabsList>
          <TabsTrigger value="team">Platform team ({users.length})</TabsTrigger>
          <TabsTrigger value="invites">Pending invites ({invites.length})</TabsTrigger>
          <TabsTrigger value="matrix">Roles & permissions</TabsTrigger>
        </TabsList>

        <TabsContent value="team" className="mt-4">
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>User</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>2FA</TableHead>
                    <TableHead>Last login</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map((u) => {
                    const isSelf = me?.user.id === u.id;
                    const locked = Boolean(u.lockedUntil && new Date(u.lockedUntil).getTime() > Date.now());
                    return (
                      <TableRow key={u.id}>
                        <TableCell>
                          <div className="font-medium">
                            {u.name} {isSelf && <Badge variant="outline" className="ml-1 text-[10px]">You</Badge>}
                          </div>
                          <div className="text-xs text-muted-foreground">{u.email}</div>
                        </TableCell>
                        <TableCell>
                          {canWrite && !isSelf ? (
                            <select
                              aria-label={`Role for ${u.email}`}
                              value={u.platformRole}
                              onChange={(e) => updateUser.mutate({ id: u.id, data: { platformRole: e.target.value } })}
                              className="h-8 rounded-md border bg-background px-2 text-xs"
                            >
                              <option value="super_admin">Super Admin</option>
                              <option value="support_agent">Support Agent</option>
                              <option value="billing_admin">Billing Admin</option>
                            </select>
                          ) : (
                            <Badge variant="outline">{ROLE_LABELS[u.platformRole as Role]}</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            <Badge variant={u.active ? "success" : "muted"}>{u.active ? "Active" : "Inactive"}</Badge>
                            {locked && <Badge variant="danger">Locked</Badge>}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={u.twoFactor ? "success" : "warning"}>
                            {u.twoFactor ? "Enabled" : "Pending setup"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : "Never"}
                        </TableCell>
                        <TableCell className="text-right">
                          {canWrite && (
                            <div className="flex flex-wrap justify-end gap-1">
                              {locked && (
                                <Button size="sm" variant="outline" onClick={() => unlockUser.mutate(u.id)}>
                                  <Unlock className="mr-1 h-3.5 w-3.5" aria-hidden /> Unlock
                                </Button>
                              )}
                              <Button size="sm" variant="outline" onClick={() => resetTwoFactor.mutate(u.id)} title="Reset 2FA">
                                <ShieldCheck className="mr-1 h-3.5 w-3.5" aria-hidden /> Reset 2FA
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => sendPwReset.mutate(u.id)} title="Send password reset">
                                <KeyRound className="mr-1 h-3.5 w-3.5" aria-hidden /> Reset PW
                              </Button>
                              {!isSelf && (
                                <Button
                                  size="sm"
                                  variant={u.active ? "ghost" : "outline"}
                                  className={u.active ? "text-destructive" : ""}
                                  onClick={() => updateUser.mutate({ id: u.id, data: { active: !u.active } })}
                                >
                                  {u.active ? "Deactivate" : "Reactivate"}
                                </Button>
                              )}
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="invites" className="mt-4">
          <Card>
            <CardContent className="p-0">
              {invites.length === 0 ? (
                <EmptyState icon={LockOpen} title="No pending platform invites" description="Invite team members as Super Admin, Support Agent or Billing Admin." />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Invitee</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Invited by</TableHead>
                      <TableHead>Expires</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {invites.map((inv) => (
                      <TableRow key={inv.id}>
                        <TableCell>
                          <div className="font-medium">{inv.name}</div>
                          <div className="text-xs text-muted-foreground">{inv.email}</div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{ROLE_LABELS[inv.role as Role] ?? inv.role}</Badge>
                        </TableCell>
                        <TableCell className="text-sm">{inv.invitedByName}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {inv.expired ? <Badge variant="danger">Expired</Badge> : inv.expiresAt.slice(0, 10)}
                        </TableCell>
                        <TableCell className="text-right">
                          {canWrite && (
                            <div className="flex justify-end gap-2">
                              <Button size="sm" variant="outline" onClick={() => resendInvite.mutate(inv.id)}>
                                Resend
                              </Button>
                              <Button size="sm" variant="ghost" className="text-destructive" onClick={() => revokeInvite.mutate(inv.id)}>
                                Revoke
                              </Button>
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="matrix" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Roles and permissions matrix (read-only)</CardTitle>
              <CardDescription>Server-enforced permissions checked on every API route inside handler().</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Area & Permission</TableHead>
                    <TableHead>Description</TableHead>
                    {matrix.roles.map((r) => (
                      <TableHead key={r} className="text-center">
                        {ROLE_LABELS[r]}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {matrix.permissions.map((row) => (
                    <TableRow key={row.perm}>
                      <TableCell>
                        <div className="font-medium">{row.group}</div>
                        <div className="font-mono text-xs text-muted-foreground">{row.perm}</div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{row.description}</TableCell>
                      {matrix.roles.map((r) => {
                        const allowed = matrix.grants[r].includes(row.perm);
                        return (
                          <TableCell key={r} className="text-center">
                            {allowed ? (
                              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-emerald-900">
                                <Check className="h-3.5 w-3.5" aria-label="Allowed" />
                              </span>
                            ) : (
                              <span className="text-xs text-muted-foreground">-</span>
                            )}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Invite platform user</DialogTitle>
            <DialogDescription>Sends a 7-day single-use setup link. 2FA enrollment is mandatory on first login.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              inviteMut.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="iu-name">Full name</Label>
              <Input id="iu-name" required value={inviteForm.name} onChange={(e) => setInviteForm((f) => ({ ...f, name: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="iu-email">Email</Label>
              <Input id="iu-email" type="email" required value={inviteForm.email} onChange={(e) => setInviteForm((f) => ({ ...f, email: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="iu-role">Platform role</Label>
              <select
                id="iu-role"
                value={inviteForm.role}
                onChange={(e) => setInviteForm((f) => ({ ...f, role: e.target.value as "super_admin" | "support_agent" | "billing_admin" }))}
                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="support_agent">Support Agent</option>
                <option value="billing_admin">Billing Admin</option>
                <option value="super_admin">Super Admin</option>
              </select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={inviteMut.isPending}>
                {inviteMut.isPending ? "Sending..." : "Send invite"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
