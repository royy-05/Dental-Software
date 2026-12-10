"use client";

import { useState } from "react";
import { LifeBuoy, Mail, Plus, StickyNote } from "lucide-react";
import { api } from "@/lib/api/client";
import { qk, useApiMutation, usePlatformCan } from "@/lib/api/session";
import { useAdminTickets, type AdminTicketItem } from "@/lib/api/admin";
import { RequirePlatformPermission, ReadOnlyBanner } from "@/components/admin/shell";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

export default function AdminSupportPage() {
  return (
    <RequirePlatformPermission perm="support:read">
      <SupportContent />
    </RequirePlatformPermission>
  );
}

function SupportContent() {
  const canWrite = usePlatformCan()("support:write");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const q = useAdminTickets({ status: statusFilter });

  const [createOpen, setCreateOpen] = useState(false);
  const [newForm, setNewForm] = useState({ clinicId: "", subject: "", category: "question", priority: "normal", body: "" });
  const [replyBody, setReplyBody] = useState("");
  const [isInternal, setIsInternal] = useState(false);

  const createTicket = useApiMutation(() => api("/api/admin/tickets", { method: "POST", body: newForm }), {
    invalidate: [qk.admin("tickets"), qk.admin("overview"), qk.admin("audit")],
    success: "Support ticket created",
    onSuccess: (created) => {
      setCreateOpen(false);
      const t = created as AdminTicketItem;
      if (t?.id) setSelectedId(t.id);
    },
  });

  const patchTicket = useApiMutation(
    ({ id, data }: { id: string; data: { status?: string; priority?: string; assigneeId?: string | null } }) =>
      api(`/api/admin/tickets/${id}`, { method: "PATCH", body: data }),
    { invalidate: [qk.admin("tickets"), qk.admin("overview"), qk.admin("audit")], success: "Ticket updated" },
  );

  const sendMessage = useApiMutation(
    ({ id }: { id: string }) => api(`/api/admin/tickets/${id}/messages`, { method: "POST", body: { body: replyBody, internal: isInternal } }),
    {
      invalidate: [qk.admin("tickets"), qk.admin("messaging"), qk.admin("audit")],
      success: isInternal ? "Internal note added" : "Email reply queued",
      onSuccess: () => setReplyBody(""),
    },
  );

  if (q.isLoading) return <LoadingState label="Loading support desk..." />;
  if (q.isError || !q.data) return <ErrorState onRetry={() => q.refetch()} />;

  const { items, clinics, agents } = q.data;
  const active = items.find((t) => t.id === selectedId) ?? items[0] ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Support desk"
        description="Track clinic tickets, assign owners, record internal notes and reply via SMTP email."
        actions={
          canWrite && clinics.length > 0 ? (
            <Button
              size="sm"
              onClick={() => {
                setNewForm({ clinicId: clinics[0]!.id, subject: "", category: "question", priority: "normal", body: "" });
                setCreateOpen(true);
              }}
            >
              <Plus className="mr-1.5 h-4 w-4" aria-hidden /> New ticket on behalf of clinic
            </Button>
          ) : undefined
        }
      />

      <ReadOnlyBanner perm="support:write" />

      <div className="flex flex-wrap gap-3">
        <select
          aria-label="Filter ticket status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-md border bg-white px-3 text-sm"
        >
          <option value="all">All statuses</option>
          <option value="open">Open</option>
          <option value="pending">Pending</option>
          <option value="resolved">Resolved</option>
          <option value="closed">Closed</option>
        </select>
      </div>

      {items.length === 0 ? (
        <Card>
          <CardContent className="p-0">
            <EmptyState
              icon={LifeBuoy}
              title="No support tickets yet"
              description={clinics.length === 0 ? "Register a clinic first, then create or track support requests here." : "Open a ticket on behalf of any registered clinic to track issues and email replies."}
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-5">
            {items.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedId(t.id)}
                className={`w-full rounded-lg border p-3.5 text-left transition ${
                  active?.id === t.id ? "border-primary bg-white shadow-sm" : "bg-white/70 hover:bg-white"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium text-sm">{t.subject}</p>
                  <Badge variant={t.status === "open" ? "danger" : t.status === "pending" ? "warning" : "success"}>{t.status}</Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t.clinicName} | Priority: {t.priority} | {t.assigneeName ? `Assigned: ${t.assigneeName}` : "Unassigned"}
                </p>
              </button>
            ))}
          </div>

          {active && (
            <Card className="lg:col-span-7">
              <CardHeader className="border-b">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-lg">{active.subject}</CardTitle>
                    <CardDescription>
                      {active.clinicName} ({active.clinicEmail || "No clinic email"}) | Created by {active.createdBy}
                    </CardDescription>
                  </div>
                  {canWrite && (
                    <div className="flex flex-wrap gap-2">
                      <select
                        aria-label="Ticket status"
                        value={active.status}
                        onChange={(e) => patchTicket.mutate({ id: active.id, data: { status: e.target.value } })}
                        className="h-8 rounded-md border bg-background px-2 text-xs"
                      >
                        <option value="open">Open</option>
                        <option value="pending">Pending</option>
                        <option value="resolved">Resolved</option>
                        <option value="closed">Closed</option>
                      </select>
                      <select
                        aria-label="Ticket priority"
                        value={active.priority}
                        onChange={(e) => patchTicket.mutate({ id: active.id, data: { priority: e.target.value } })}
                        className="h-8 rounded-md border bg-background px-2 text-xs"
                      >
                        <option value="low">Low</option>
                        <option value="normal">Normal</option>
                        <option value="high">High</option>
                        <option value="urgent">Urgent</option>
                      </select>
                      <select
                        aria-label="Ticket assignee"
                        value={active.assigneeId ?? ""}
                        onChange={(e) => patchTicket.mutate({ id: active.id, data: { assigneeId: e.target.value || null } })}
                        className="h-8 rounded-md border bg-background px-2 text-xs"
                      >
                        <option value="">Unassigned</option>
                        {agents.map((a) => (
                          <option key={a.id} value={a.id}>{a.name}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </CardHeader>

              <CardContent className="space-y-4 pt-4">
                <div className="max-h-72 space-y-3 overflow-y-auto">
                  {active.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-lg border p-3 text-sm ${m.internal ? "border-amber-200 bg-amber-50/70" : "bg-muted/20"}`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span className="font-semibold text-foreground">{m.authorName}</span>
                        <div className="flex items-center gap-2">
                          {m.internal && (
                            <Badge variant="warning" className="text-[10px]">
                              <StickyNote className="mr-1 h-3 w-3" /> Internal note
                            </Badge>
                          )}
                          {m.emailedTo && (
                            <Badge variant="info" className="text-[10px]">
                              <Mail className="mr-1 h-3 w-3" /> Emailed {m.emailedTo}
                            </Badge>
                          )}
                          <span>{new Date(m.at).toLocaleString()}</span>
                        </div>
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap">{m.body}</p>
                    </div>
                  ))}
                </div>

                {canWrite && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      sendMessage.mutate({ id: active.id });
                    }}
                    className="space-y-3 border-t pt-4"
                  >
                    <div className="flex items-center justify-between">
                      <Label htmlFor="tk-reply">{isInternal ? "Add internal note (team only)" : "Reply to clinic by email"}</Label>
                      <label className="flex cursor-pointer items-center gap-2 text-xs">
                        <Switch checked={isInternal} onCheckedChange={setIsInternal} />
                        <span>Internal note</span>
                      </label>
                    </div>
                    <Textarea id="tk-reply" rows={3} required value={replyBody} onChange={(e) => setReplyBody(e.target.value)} placeholder={isInternal ? "Internal triage note..." : "Write a response to send via email..."} />
                    <Button type="submit" size="sm" disabled={sendMessage.isPending}>
                      {isInternal ? "Save internal note" : "Send email reply"}
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create ticket on behalf of clinic</DialogTitle>
            <DialogDescription>Creates a support record linked to the selected clinic.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); createTicket.mutate(); }} className="space-y-3">
            <div className="space-y-1">
              <Label>Clinic</Label>
              <select value={newForm.clinicId} onChange={(e) => setNewForm((f) => ({ ...f, clinicId: e.target.value }))} className="h-9 w-full rounded-md border bg-background px-3 text-sm">
                {clinics.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="space-y-1"><Label>Subject</Label><Input required value={newForm.subject} onChange={(e) => setNewForm((f) => ({ ...f, subject: e.target.value }))} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Category</Label>
                <select value={newForm.category} onChange={(e) => setNewForm((f) => ({ ...f, category: e.target.value }))} className="h-9 w-full rounded-md border bg-background px-3 text-sm">
                  <option value="question">Question</option>
                  <option value="bug">Bug</option>
                  <option value="billing">Billing</option>
                  <option value="feature_request">Feature request</option>
                  <option value="integrations">Integrations</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label>Priority</Label>
                <select value={newForm.priority} onChange={(e) => setNewForm((f) => ({ ...f, priority: e.target.value }))} className="h-9 w-full rounded-md border bg-background px-3 text-sm">
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
            </div>
            <div className="space-y-1"><Label>Initial details</Label><Textarea rows={4} required value={newForm.body} onChange={(e) => setNewForm((f) => ({ ...f, body: e.target.value }))} /></div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createTicket.isPending}>Create ticket</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
