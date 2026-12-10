"use client";

import { useState } from "react";
import { Mail, MessageSquareOff, RefreshCw } from "lucide-react";
import { api } from "@/lib/api/client";
import { qk, useApiMutation } from "@/lib/api/session";
import { useAdminMessaging, type AdminLibraryTemplate } from "@/lib/api/admin";
import { RequirePlatformPermission } from "@/components/admin/shell";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

const PREVIEW_VARS: Record<string, string> = {
  "{{name}}": "Dr. Nadia Al Mansoor",
  "{{inviter_name}}": "Platform Admin",
  "{{role}}": "Clinic Owner",
  "{{clinic_name}}": "Crescent Dental Dubai",
  "{{practice_name}}": "Crescent Dental Dubai",
  "{{patient_name}}": "Amina Patel",
  "{{rfv_name}}": "Consultation",
  "{{apt_date}}": "2026-12-18",
  "{{start_time}}": "10:30",
  "{{provider_name}}": "Dr. Nadia Al Mansoor",
  "{{action_url}}": "https://app.kivihealth.example/admin/invite/sample",
  "{{reschedule_link}}": "https://app.kivihealth.example/book/crescent/manage/sample",
  "{{ip}}": "198.51.100.14",
  "{{device}}": "Chrome on Windows",
  "{{at}}": "2026-12-11 09:42 UTC",
  "{{changed_at}}": "2026-12-11 09:42 UTC",
};

function renderPreview(text: string) {
  let out = text;
  for (const [k, v] of Object.entries(PREVIEW_VARS)) {
    out = out.split(k).join(v);
  }
  return out;
}

export default function AdminMessagingPage() {
  return (
    <RequirePlatformPermission perm="messaging:write">
      <MessagingContent />
    </RequirePlatformPermission>
  );
}

function MessagingContent() {
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const q = useAdminMessaging({ status: statusFilter, q: search || undefined, page });

  const [editing, setEditing] = useState<AdminLibraryTemplate | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [enabled, setEnabled] = useState(true);

  const saveTpl = useApiMutation(
    () => api("/api/admin/messaging", { method: "PATCH", body: { id: editing?.id, subject, body, enabled } }),
    { invalidate: [qk.admin("messaging"), qk.admin("lib-templates")], success: "Email template saved", onSuccess: () => setEditing(null) },
  );

  const retryEmail = useApiMutation(
    (id: string) => api(`/api/admin/messages/${id}/retry`, { method: "POST" }),
    { invalidate: [qk.admin("messaging"), qk.admin("overview")], success: "Queued email for retry" },
  );

  if (q.isLoading) return <LoadingState label="Loading messaging & delivery logs..." />;
  if (q.isError || !q.data) return <ErrorState onRetry={() => q.refetch()} />;

  const { smtp, templates, logs } = q.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Messaging (Email)"
        description="SMTP delivery status, editable global email templates and email delivery log."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base">
                <Mail className="h-4 w-4 text-primary" aria-hidden /> Email transport (SMTP)
              </CardTitle>
              <Badge variant={smtp.configured ? "success" : "warning"}>
                {smtp.configured ? "SMTP active" : "Console fallback"}
              </Badge>
            </div>
            <CardDescription>
              {smtp.configured
                ? `Sending via ${smtp.host}:${smtp.port} (from ${smtp.from})`
                : "SMTP_HOST is empty. Emails including invite and reset links print to the server terminal."}
            </CardDescription>
          </CardHeader>
        </Card>

        <Card className="bg-muted/30">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base text-muted-foreground">
                <MessageSquareOff className="h-4 w-4" aria-hidden /> SMS &amp; WhatsApp
              </CardTitle>
              <Badge variant="muted">Coming later</Badge>
            </div>
            <CardDescription>
              SMS and WhatsApp messaging channels are intentionally disabled for this release and planned for a later phase.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>

      <Tabs defaultValue="logs">
        <TabsList>
          <TabsTrigger value="logs">Delivery log ({logs.total})</TabsTrigger>
          <TabsTrigger value="templates">Email templates ({templates.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="logs" className="mt-4 space-y-4">
          <div className="flex flex-wrap gap-3 rounded-lg border bg-white p-3">
            <Input
              placeholder="Search recipient, template or subject..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full sm:w-64"
            />
            <select
              aria-label="Filter email status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            >
              <option value="all">All statuses</option>
              <option value="queued">Queued</option>
              <option value="sent">Sent</option>
              <option value="failed">Failed</option>
            </select>
          </div>

          <Card>
            <CardContent className="p-0">
              {logs.items.length === 0 ? (
                <EmptyState icon={Mail} title="No emails logged yet" description="Invitations, password resets, security alerts and test emails appear here." />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Recipient</TableHead>
                      <TableHead>Template</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Error</TableHead>
                      <TableHead>Time</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {logs.items.map((l) => (
                      <TableRow key={l.id}>
                        <TableCell>
                          <div className="font-medium">{l.to}</div>
                          <div className="max-w-xs truncate text-xs text-muted-foreground">{l.subject}</div>
                        </TableCell>
                        <TableCell className="font-mono text-xs">{l.templateKey}</TableCell>
                        <TableCell>
                          <Badge variant={l.status === "sent" ? "success" : l.status === "failed" ? "danger" : "info"}>{l.status}</Badge>
                        </TableCell>
                        <TableCell className="max-w-xs truncate text-xs text-destructive">{l.error || "-"}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{new Date(l.createdAt).toLocaleString()}</TableCell>
                        <TableCell className="text-right">
                          {l.status === "failed" && (
                            <Button size="sm" variant="outline" onClick={() => retryEmail.mutate(l.id)} disabled={retryEmail.isPending}>
                              <RefreshCw className="mr-1 h-3.5 w-3.5" aria-hidden /> Retry
                            </Button>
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

        <TabsContent value="templates" className="mt-4">
          <div className="grid gap-4 md:grid-cols-2">
            {templates.map((t) => (
              <Card key={t.id}>
                <CardHeader className="flex flex-row items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">{t.name || t.event}</CardTitle>
                    <CardDescription className="font-mono text-xs">{t.event}</CardDescription>
                  </div>
                  <Badge variant={t.enabled ? "success" : "muted"}>{t.enabled ? "Enabled" : "Disabled"}</Badge>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <p className="font-medium text-foreground">{t.subject}</p>
                  <pre className="max-h-32 overflow-y-auto whitespace-pre-wrap rounded-md border bg-muted/30 p-2.5 text-xs text-muted-foreground">{t.body}</pre>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditing(t);
                      setSubject(t.subject);
                      setBody(t.body);
                      setEnabled(t.enabled);
                    }}
                  >
                    Edit &amp; preview
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit template: {editing?.name || editing?.event}</DialogTitle>
            <DialogDescription>Variables such as {"{{name}}"}, {"{{action_url}}"}, {"{{clinic_name}}"} render at send time.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>Enabled</Label>
                <Switch checked={enabled} onCheckedChange={setEnabled} />
              </div>
              <div className="space-y-1">
                <Label>Subject</Label>
                <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Plain-text / message body</Label>
                <Textarea rows={9} value={body} onChange={(e) => setBody(e.target.value)} />
              </div>
            </div>
            <div className="space-y-2 rounded-lg border bg-muted/20 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sample preview</p>
              <p className="text-sm font-semibold">{renderPreview(subject)}</p>
              <pre className="whitespace-pre-wrap text-xs text-muted-foreground">{renderPreview(body)}</pre>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={() => saveTpl.mutate()} disabled={saveTpl.isPending}>Save template</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
