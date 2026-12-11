"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldAlert, UserCog } from "lucide-react";
import { api } from "@/lib/api/client";
import { qk, useApiMutation } from "@/lib/api/session";
import { useAdminImpersonation } from "@/lib/api/admin";
import { RequirePlatformPermission } from "@/components/admin/shell";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function AdminImpersonationPage() {
  return (
    <RequirePlatformPermission perm="impersonate:use">
      <ImpersonationContent />
    </RequirePlatformPermission>
  );
}

function ImpersonationContent() {
  const router = useRouter();
  const q = useAdminImpersonation();
  const [clinicId, setClinicId] = useState("");
  const [reason, setReason] = useState("");

  const startMut = useApiMutation(
    () => api<{ ok: boolean; clinicId: string; clinicSlug: string }>("/api/admin/impersonation", { method: "POST", body: { clinicId, reason } }),
    {
      invalidate: [qk.me, qk.admin("impersonation"), qk.admin("audit")],
      success: "Read-only impersonation session started",
      onSuccess: (res) => {
        if (res.clinicSlug) router.push(`/clinic/${res.clinicSlug}`);
      },
    },
  );

  const stopMut = useApiMutation(
    () => api("/api/admin/impersonation", { method: "DELETE" }),
    { invalidate: [qk.me, qk.admin("impersonation"), qk.admin("audit")], success: "Ended impersonation session" },
  );

  if (q.isLoading) return <LoadingState label="Loading impersonation controls..." />;
  if (q.isError || !q.data) return <ErrorState onRetry={() => q.refetch()} />;

  const { clinicPanelEnabled, ttlMinutes, active, clinics } = q.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clinic impersonation"
        description="Audited time-boxed clinic troubleshooting sessions."
      />

      {active && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-950">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden />
            <div>
              <p className="font-semibold">Currently impersonating {active.clinicName}</p>
              <p className="text-xs">Reason: {active.reason} | Expires: {new Date(active.expiresAt).toLocaleTimeString()}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {active.clinicSlug && (
              <Button asChild variant="outline" size="sm">
                <Link href={`/clinic/${active.clinicSlug}`}>Open clinic view</Link>
              </Button>
            )}
            <Button variant="destructive" size="sm" onClick={() => stopMut.mutate()} disabled={stopMut.isPending}>
              Exit impersonation
            </Button>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserCog className="h-4 w-4 text-primary" aria-hidden /> Start audited impersonation
            </CardTitle>
            <CardDescription>
              Sessions expire automatically after {ttlMinutes} minutes and block password, 2FA and billing changes.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!clinicPanelEnabled && (
              <div className="rounded-md border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-950">
                Available when the clinic panel launches.
              </div>
            )}

            {clinics.length === 0 ? (
              <EmptyState title="No registered clinics yet" description="Clinics appear here once created under the Clinics tab." />
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  startMut.mutate();
                }}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="imp-clinic">Target clinic</Label>
                  <select
                    id="imp-clinic"
                    value={clinicId}
                    onChange={(e) => setClinicId(e.target.value)}
                    disabled={!clinicPanelEnabled}
                    className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                  >
                    <option value="">Select clinic...</option>
                    {clinics.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.status})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="imp-reason">Mandatory support reason</Label>
                  <Input
                    id="imp-reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    disabled={!clinicPanelEnabled}
                    placeholder="Ticket # or troubleshooting purpose (min 5 characters)"
                  />
                </div>

                <Button type="submit" disabled={!clinicPanelEnabled || !clinicId || reason.trim().length < 5 || startMut.isPending}>
                  Start impersonation session
                </Button>
                {!clinicPanelEnabled && (
                  <p className="text-xs text-muted-foreground">Available when the clinic panel launches</p>
                )}
              </form>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="text-base">Safety guardrails</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm text-muted-foreground">
            <div className="flex items-center justify-between border-b pb-2">
              <span>Mandatory reason &amp; audit trail</span>
              <Badge variant="success">Enforced</Badge>
            </div>
            <div className="flex items-center justify-between border-b pb-2">
              <span>Maximum session duration</span>
              <Badge variant="outline">{ttlMinutes} minutes</Badge>
            </div>
            <div className="flex items-center justify-between border-b pb-2">
              <span>Persistent red exit banner</span>
              <Badge variant="success">Active</Badge>
            </div>
            <div className="flex items-center justify-between border-b pb-2">
              <span>Password, 2FA &amp; billing mutations</span>
              <Badge variant="danger">Blocked</Badge>
            </div>
            <div className="flex items-center justify-between">
              <span>Suspended clinics</span>
              <Badge variant="outline">Super Admin only</Badge>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
