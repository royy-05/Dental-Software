"use client";

import { useEffect, useState } from "react";
import { Activity, Database, Mail, Send, Settings } from "lucide-react";
import { api } from "@/lib/api/client";
import { qk, useApiMutation, usePlatformCan } from "@/lib/api/session";
import { useAdminSystem } from "@/lib/api/admin";
import { RequirePlatformPermission, ReadOnlyBanner } from "@/components/admin/shell";
import { PageHeader, StatCard } from "@/components/shared/page-header";
import { ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export default function AdminSystemPage() {
  return (
    <RequirePlatformPermission perm="system:read">
      <SystemContent />
    </RequirePlatformPermission>
  );
}

function SystemContent() {
  const canWrite = usePlatformCan()("system:write");
  const q = useAdminSystem();

  const [testEmailTo, setTestEmailTo] = useState("");
  const [settingsForm, setSettingsForm] = useState({
    platformName: "Kivi Health",
    supportEmail: "",
    defaultTimeZone: "Asia/Dubai",
    sessionIdleMinutes: 30,
    dataRetentionDays: 2555,
    maintenanceMode: false,
  });

  useEffect(() => {
    if (!q.data?.settings) return;
    const s = q.data.settings;
    setSettingsForm({
      platformName: s.branding?.platformName ?? "Kivi Health",
      supportEmail: s.supportEmail ?? "",
      defaultTimeZone: s.defaultTimeZone ?? "Asia/Dubai",
      sessionIdleMinutes: s.sessionIdleMinutes ?? 30,
      dataRetentionDays: s.dataRetentionDays ?? 2555,
      maintenanceMode: Boolean(s.maintenanceMode),
    });
  }, [q.data?.settings]);

  const sendTestEmail = useApiMutation(
    () => api("/api/admin/system/test-email", { method: "POST", body: { to: testEmailTo } }),
    { invalidate: [qk.admin("messaging"), qk.admin("system"), qk.admin("overview")], success: "Test email queued through pg-boss" },
  );

  const saveSettings = useApiMutation(
    () =>
      api("/api/admin/settings", {
        method: "PATCH",
        body: {
          ...settingsForm,
          sessionIdleMinutes: Number(settingsForm.sessionIdleMinutes),
          dataRetentionDays: Number(settingsForm.dataRetentionDays),
        },
      }),
    { invalidate: [qk.admin("system"), qk.admin("overview"), qk.admin("audit")], success: "Platform settings saved" },
  );

  if (q.isLoading) return <LoadingState label="Loading system telemetry..." />;
  if (q.isError || !q.data) return <ErrorState onRetry={() => q.refetch()} />;

  const { smtp, queue, emailQueue, jobs, retention, environment } = q.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="System health & configuration"
        description="SMTP status, pg-boss worker queue, background schedules, retention policy and platform defaults."
      />

      <ReadOnlyBanner perm="system:write" />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Email driver"
          value={smtp.configured ? "SMTP" : "Console"}
          hint={smtp.configured ? `${smtp.host}:${smtp.port}` : "Logs to terminal"}
        />
        <StatCard
          label="pg-boss jobs"
          value={queue.available ? queue.pending + queue.active : "-"}
          hint={queue.available ? `${queue.failed} failed` : "Queue schema waiting for worker"}
        />
        <StatCard label="Email queue" value={emailQueue.queued} hint={`${emailQueue.sent} sent, ${emailQueue.failed} failed`} />
        <StatCard
          label="Retention purge due"
          value={retention.clinicsDueForPurge}
          hint={`Clinics deleted > ${retention.purgeDelayDays}d ago`}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Mail className="h-4 w-4 text-primary" aria-hidden /> SMTP diagnostics
            </CardTitle>
            <CardDescription>
              {smtp.configured
                ? `Configured host ${smtp.host} on port ${smtp.port} (from ${smtp.from}).`
                : "SMTP_HOST is currently empty. Emails print in full to the Node/worker console."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendTestEmail.mutate();
              }}
              className="flex flex-wrap gap-2"
            >
              <Input
                type="email"
                required
                disabled={!canWrite}
                value={testEmailTo}
                onChange={(e) => setTestEmailTo(e.target.value)}
                placeholder="recipient@example.com"
                className="flex-1"
              />
              <Button type="submit" disabled={!canWrite || !testEmailTo || sendTestEmail.isPending}>
                <Send className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Send test email
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Database className="h-4 w-4 text-primary" aria-hidden /> Environment &amp; backups
            </CardTitle>
            <CardDescription>
              Version <span className="font-mono">{environment.appVersion}</span> | Environment{" "}
              <Badge variant="outline" className="font-mono">{environment.nodeEnv}</Badge>
            </CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            <p className="rounded-md border bg-muted/30 p-3 text-xs leading-relaxed">{environment.backupNote}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Activity className="h-4 w-4 text-primary" aria-hidden /> Worker job schedules
          </CardTitle>
          <CardDescription>Background queues executed by npm run worker.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Job name</TableHead>
                <TableHead>Schedule</TableHead>
                <TableHead>Last run</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Last result</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {jobs.map((j) => (
                <TableRow key={j.jobName}>
                  <TableCell>
                    <div className="font-mono text-xs font-semibold">{j.jobName}</div>
                    <div className="text-xs text-muted-foreground">{j.description}</div>
                  </TableCell>
                  <TableCell className="text-xs">{j.schedule}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{j.lastRunAt ? new Date(j.lastRunAt).toLocaleString() : "Not yet run"}</TableCell>
                  <TableCell>
                    <Badge variant={j.lastStatus === "ok" ? "success" : j.lastStatus === "failed" ? "danger" : "muted"}>
                      {j.lastStatus}
                    </Badge>
                  </TableCell>
                  <TableCell className="max-w-xs truncate text-xs text-muted-foreground">{j.lastResult || "-"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Settings className="h-4 w-4 text-primary" aria-hidden /> Platform settings
          </CardTitle>
          <CardDescription>Changes require password or 2FA re-authentication within the last 10 minutes.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveSettings.mutate();
            }}
            className="grid gap-4 sm:grid-cols-2"
          >
            <div className="space-y-1.5">
              <Label htmlFor="sys-name">Platform name</Label>
              <Input
                id="sys-name"
                disabled={!canWrite}
                value={settingsForm.platformName}
                onChange={(e) => setSettingsForm((s) => ({ ...s, platformName: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sys-email">Support email</Label>
              <Input
                id="sys-email"
                type="email"
                disabled={!canWrite}
                value={settingsForm.supportEmail}
                onChange={(e) => setSettingsForm((s) => ({ ...s, supportEmail: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sys-tz">Default time zone</Label>
              <Input
                id="sys-tz"
                disabled={!canWrite}
                value={settingsForm.defaultTimeZone}
                onChange={(e) => setSettingsForm((s) => ({ ...s, defaultTimeZone: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sys-idle">Session idle timeout (5 to 120 minutes)</Label>
              <Input
                id="sys-idle"
                type="number"
                min={5}
                max={120}
                disabled={!canWrite}
                value={settingsForm.sessionIdleMinutes}
                onChange={(e) => setSettingsForm((s) => ({ ...s, sessionIdleMinutes: Number(e.target.value) }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sys-ret">Data retention (days)</Label>
              <Input
                id="sys-ret"
                type="number"
                min={30}
                max={3650}
                disabled={!canWrite}
                value={settingsForm.dataRetentionDays}
                onChange={(e) => setSettingsForm((s) => ({ ...s, dataRetentionDays: Number(e.target.value) }))}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <p className="text-sm font-medium">Maintenance mode</p>
                <p className="text-xs text-muted-foreground">Display platform-wide maintenance banner</p>
              </div>
              <Switch
                disabled={!canWrite}
                checked={settingsForm.maintenanceMode}
                onCheckedChange={(checked) => setSettingsForm((s) => ({ ...s, maintenanceMode: checked }))}
              />
            </div>
            {canWrite && (
              <div className="sm:col-span-2">
                <Button type="submit" disabled={saveSettings.isPending}>
                  {saveSettings.isPending ? "Saving..." : "Save platform settings"}
                </Button>
              </div>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
