"use client";

import Link from "next/link";
import { AlertTriangle, CheckCircle2, Circle, Mail, ShieldCheck, Building2, Users } from "lucide-react";
import { useAdminOverview } from "@/lib/api/admin";
import { RequirePlatformPermission } from "@/components/admin/shell";
import { PageHeader, StatCard } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function AdminOverviewPage() {
  return (
    <RequirePlatformPermission perm="clinics:read">
      <OverviewContent />
    </RequirePlatformPermission>
  );
}

function OverviewContent() {
  const q = useAdminOverview();
  if (q.isLoading) return <LoadingState label="Loading platform overview..." />;
  if (q.isError || !q.data) return <ErrorState onRetry={() => q.refetch()} />;

  const { clinicsByStatus, platformUsers, pendingInvites, queuedEmails, failedEmailsLast24h, setupChecklist, recentAudit } = q.data;

  const checklistItems = [
    {
      done: setupChecklist.smtpConfigured,
      label: setupChecklist.smtpConfigured ? "SMTP server configured" : "SMTP server not configured (using terminal console driver)",
      href: "/admin/system",
      cta: "Check System",
    },
    {
      done: setupChecklist.twoFactorEnabled,
      label: "Two-factor authentication active on your account",
      href: "/admin/account",
      cta: "Manage 2FA",
    },
    {
      done: setupChecklist.firstClinicRegistered,
      label: setupChecklist.firstClinicRegistered ? "At least one clinic registered" : "Register your first clinic",
      href: "/admin/clinics",
      cta: "Open Clinics",
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform overview"
        description="Live operational counts from PostgreSQL, email queue status and recent security events."
        actions={
          <Button asChild size="sm">
            <Link href="/admin/clinics">Manage clinics</Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Clinics"
          value={clinicsByStatus.total}
          hint={`${clinicsByStatus.active} active, ${clinicsByStatus.trial} trial, ${clinicsByStatus.suspended} suspended`}
        />
        <StatCard label="Platform users" value={platformUsers} hint="Admin, support & billing staff" />
        <StatCard label="Pending invites" value={pendingInvites} hint="Unaccepted 7-day links" />
        <StatCard label="Queued emails" value={queuedEmails} hint="Pending in SMTP worker" />
        <StatCard
          label="Failed emails (24h)"
          value={failedEmailsLast24h}
          hint={failedEmailsLast24h > 0 ? "Review in Messaging tab" : "No failures"}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4 text-primary" aria-hidden />
              Platform readiness checklist
            </CardTitle>
            <CardDescription>Verify email transport, operator security and clinic onboarding.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {checklistItems.map((item) => (
              <div key={item.label} className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
                <div className="flex items-center gap-2.5">
                  {item.done ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden />
                  ) : (
                    <Circle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden />
                  )}
                  <span>{item.label}</span>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link href={item.href}>{item.cta}</Link>
                </Button>
              </div>
            ))}

            <div className="mt-2 grid grid-cols-3 gap-2 rounded-lg border bg-muted/30 p-3 text-center text-xs">
              <div>
                <p className="font-semibold text-foreground">{clinicsByStatus.active}</p>
                <p className="text-muted-foreground">Active</p>
              </div>
              <div>
                <p className="font-semibold text-foreground">{clinicsByStatus.suspended}</p>
                <p className="text-muted-foreground">Suspended</p>
              </div>
              <div>
                <p className="font-semibold text-foreground">{clinicsByStatus.deleted}</p>
                <p className="text-muted-foreground">Soft-deleted</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Recent audit activity</CardTitle>
              <CardDescription>Latest privileged actions recorded across the platform.</CardDescription>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href="/admin/audit">Full audit log</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {recentAudit.length === 0 ? (
              <EmptyState
                title="No audit events yet"
                description="Sign-ins, clinic provisioning, role changes and settings updates will appear here automatically."
              />
            ) : (
              <div className="divide-y">
                {recentAudit.map((entry) => (
                  <div key={entry.id} className="flex items-start justify-between gap-4 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">{entry.action}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {entry.actorName} on {entry.target}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <Badge variant="muted">{entry.category}</Badge>
                      <p className="mt-1 text-[11px] text-muted-foreground">{new Date(entry.at).toLocaleString()}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {failedEmailsLast24h > 0 && (
        <div className="flex items-center justify-between gap-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-950">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-700" aria-hidden />
            <span>{failedEmailsLast24h} email(s) failed in the last 24 hours. Inspect errors or retry delivery.</span>
          </div>
          <Button asChild size="sm" variant="outline">
            <Link href="/admin/messaging">
              <Mail className="mr-1.5 h-3.5 w-3.5" /> Open Messaging
            </Link>
          </Button>
        </div>
      )}

      {clinicsByStatus.total === 0 && (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-between gap-4 p-6 sm:flex-row">
            <div className="flex items-center gap-3">
              <Building2 className="h-8 w-8 text-primary" aria-hidden />
              <div>
                <p className="font-semibold">Fresh workspace ready</p>
                <p className="text-sm text-muted-foreground">Start by registering your first clinic or inviting additional platform team members.</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/users">
                  <Users className="mr-1.5 h-3.5 w-3.5" /> Invite platform user
                </Link>
              </Button>
              <Button asChild size="sm">
                <Link href="/admin/clinics">Register first clinic</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
