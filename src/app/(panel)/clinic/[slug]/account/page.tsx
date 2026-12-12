"use client";

import { useEffect, useState } from "react";
import { Check, Copy, KeyRound, Laptop, ShieldCheck } from "lucide-react";
import { api, errorMessage } from "@/lib/api/client";
import { qk, useApiMutation } from "@/lib/api/session";
import { useAccountInfo } from "@/lib/api/admin";
import { useClinicContext } from "@/components/clinic/shell";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PASSWORD_HELP } from "@/components/shared/set-password-form";
import { ROLE_LABELS } from "@/types";

export default function ClinicAccountPage() {
  const { role } = useClinicContext();
  const accountQ = useAccountInfo();
  const [name, setName] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);
  const [newRecoveryCodes, setNewRecoveryCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (accountQ.data?.user.name) setName(accountQ.data.user.name);
  }, [accountQ.data?.user.name]);

  const updateName = useApiMutation(
    (nextName: string) => api("/api/account", { method: "PATCH", body: { name: nextName } }),
    { invalidate: [["account"], qk.me], success: "Profile name updated" },
  );

  const changePw = useApiMutation(
    () => api("/api/auth/password/change", { method: "POST", body: { current: currentPassword, next: newPassword } }),
    {
      invalidate: [["account"]],
      success: "Password changed and other sessions revoked",
      onSuccess: () => {
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setPwError(null);
      },
    },
  );

  const regenRecovery = useApiMutation(
    () => api<{ recoveryCodes: string[] }>("/api/auth/2fa/recovery", { method: "POST" }),
    {
      invalidate: [["account"]],
      success: "Generated 10 new single-use recovery codes",
      onSuccess: (res) => setNewRecoveryCodes(res.recoveryCodes),
    },
  );

  const revokeSession = useApiMutation(
    (id: string) => api(`/api/account/sessions/${id}`, { method: "DELETE" }),
    { invalidate: [["account"]], success: "Session revoked" },
  );

  const revokeOthers = useApiMutation(
    () => api("/api/account/sessions", { method: "DELETE" }),
    { invalidate: [["account"]], success: "Revoked all other active sessions" },
  );

  if (accountQ.isLoading) return <LoadingState label="Loading account settings..." />;
  if (accountQ.isError || !accountQ.data) return <ErrorState error={accountQ.error} onRetry={() => accountQ.refetch()} />;

  const { user, recoveryCodesRemaining, sessions } = accountQ.data;

  const submitPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setPwError("New passwords do not match.");
      return;
    }
    setPwError(null);
    changePw.mutate(undefined, {
      onError: (err) => setPwError(errorMessage(err)),
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Account & security"
        description="Manage your display name, password, two-factor recovery codes, and active sessions."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border-[#E2E5E1]">
          <CardHeader>
            <CardTitle>Profile details</CardTitle>
            <CardDescription>
              {user.email} ({role ? ROLE_LABELS[role] : "Clinic staff"})
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateName.mutate(name);
              }}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="c-acct-name">Display name</Label>
                <Input id="c-acct-name" value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
              <Button type="submit" className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" disabled={updateName.isPending || !name.trim()}>
                {updateName.isPending ? "Saving..." : "Save name"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="border-[#E2E5E1]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[#0D4F4B]" aria-hidden />
              Two-factor authentication
            </CardTitle>
            <CardDescription>TOTP is mandatory for all clinic accounts.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between rounded-lg border bg-muted/30 p-3 text-sm">
              <div>
                <p className="font-medium">Authenticator app</p>
                <p className="text-xs text-muted-foreground">{recoveryCodesRemaining} unused recovery codes remaining</p>
              </div>
              <Badge variant={user.twoFactor ? "success" : "warning"}>{user.twoFactor ? "Enabled" : "Pending setup"}</Badge>
            </div>

            <Button
              variant="outline"
              onClick={() => regenRecovery.mutate()}
              disabled={regenRecovery.isPending || !user.twoFactor}
            >
              <KeyRound className="mr-2 h-4 w-4" aria-hidden />
              {regenRecovery.isPending ? "Generating..." : "Regenerate 10 recovery codes"}
            </Button>

            {newRecoveryCodes && (
              <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold">New single-use codes (store safely, shown once)</p>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      await navigator.clipboard.writeText(newRecoveryCodes.join("\n"));
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                  >
                    {copied ? <Check className="mr-1 h-3.5 w-3.5" /> : <Copy className="mr-1 h-3.5 w-3.5" />}
                    {copied ? "Copied" : "Copy"}
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-1.5 font-mono text-xs">
                  {newRecoveryCodes.map((c) => (
                    <span key={c} className="rounded bg-background px-2 py-1 text-center">
                      {c}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border-[#E2E5E1]">
          <CardHeader>
            <CardTitle>Change password</CardTitle>
            <CardDescription>{PASSWORD_HELP}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submitPassword} className="space-y-4">
              {pwError && (
                <p role="alert" className="text-sm text-destructive">
                  {pwError}
                </p>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="c-cp-current">Current password</Label>
                <Input id="c-cp-current" type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="c-cp-new">New password</Label>
                <Input id="c-cp-new" type="password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="c-cp-confirm">Confirm new password</Label>
                <Input id="c-cp-confirm" type="password" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
              </div>
              <Button type="submit" className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" disabled={changePw.isPending}>
                {changePw.isPending ? "Updating..." : "Update password"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="border-[#E2E5E1]">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Laptop className="h-5 w-5" aria-hidden />
                Active sessions
              </CardTitle>
              <CardDescription>Signed-in browsers and devices for this account.</CardDescription>
            </div>
            {sessions.length > 1 && (
              <Button variant="outline" size="sm" onClick={() => revokeOthers.mutate()} disabled={revokeOthers.isPending}>
                Sign out others
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-3">
            {sessions.map((s) => (
              <div key={s.id} className="flex items-start justify-between gap-3 rounded-lg border p-3 text-sm">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold">{s.ip || "unknown IP"}</span>
                    {s.current && <Badge variant="success">Current session</Badge>}
                  </div>
                  <p className="truncate text-xs text-muted-foreground">{s.userAgent || "Unknown device"}</p>
                  <p className="text-xs text-muted-foreground">Last active: {new Date(s.lastSeenAt).toLocaleString()}</p>
                </div>
                {!s.current && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive"
                    onClick={() => revokeSession.mutate(s.id)}
                    disabled={revokeSession.isPending}
                  >
                    Revoke
                  </Button>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
