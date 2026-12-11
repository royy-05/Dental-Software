"use client";

import { useState } from "react";
import { z } from "zod";
import { LifeBuoy, Plus, Send } from "lucide-react";
import { RequireClinicPermission } from "@/components/shared/guards";
import { useClinicContext } from "@/components/clinic/shell";
import { useTickets } from "@/lib/api/clinic";
import { api, errorMessage } from "@/lib/api/client";
import { qk, useApiMutation } from "@/lib/api/session";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { TicketCategory, TicketPriority } from "@/types";

const ticketSchema = z.object({
  subject: z.string().trim().min(4, "Subject must be at least 4 characters").max(200),
  category: z.enum(["bug", "question", "billing", "feature_request", "integrations", "other"]),
  priority: z.enum(["low", "normal", "high", "urgent"]),
  body: z.string().trim().min(10, "Describe your question in at least 10 characters").max(5000),
});

export default function ClinicSupportPage() {
  return (
    <RequireClinicPermission perm="support:raise">
      <SupportContent />
    </RequireClinicPermission>
  );
}

function SupportContent() {
  const { clinicId } = useClinicContext();
  const ticketsQ = useTickets();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<{
    subject: string;
    category: TicketCategory;
    priority: TicketPriority;
    body: string;
  }>({
    subject: "",
    category: "question",
    priority: "normal",
    body: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const createTicket = useApiMutation(
    (payload: typeof form) =>
      api(`/api/clinics/${clinicId}/tickets`, { method: "POST", body: JSON.stringify(payload) }),
    {
      invalidate: [qk.clinicRes(clinicId, "tickets")],
      success: "Support ticket submitted",
      onSuccess: () => {
        setOpen(false);
        setForm({ subject: "", category: "question", priority: "normal", body: "" });
      },
    },
  );

  const sendReply = useApiMutation(
    (vars: { id: string; body: string }) =>
      api(`/api/clinics/${clinicId}/tickets/${vars.id}/messages`, {
        method: "POST",
        body: JSON.stringify({ body: vars.body }),
      }),
    {
      invalidate: [qk.clinicRes(clinicId, "tickets")],
      success: "Reply sent",
      onSuccess: () => setReplyBody(""),
    },
  );

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    const parsed = ticketSchema.safeParse(form);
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
      await createTicket.mutateAsync(parsed.data);
    } catch (err) {
      setErrors({ _form: errorMessage(err) });
    }
  }

  if (ticketsQ.isLoading) return <LoadingState label="Loading support tickets..." />;
  if (ticketsQ.isError || !ticketsQ.data) return <ErrorState error={ticketsQ.error} onRetry={() => ticketsQ.refetch()} />;

  const list = ticketsQ.data;
  const active = list.find((t) => t.id === selectedId) ?? list[0] ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Support"
        description="Contact Kivi Health platform support and track ticket replies."
        actions={
          <Button size="sm" className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" onClick={() => setOpen(true)}>
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            New ticket
          </Button>
        }
      />

      {list.length === 0 ? (
        <Card className="border-[#E2E5E1]">
          <CardContent className="p-0">
            <EmptyState
              icon={LifeBuoy}
              title="No support tickets yet"
              description="Need help with schedules, billing, or team access? Open a support ticket."
              action={
                <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
                  Raise first ticket
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base">Your tickets ({list.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {list.map((t) => {
                const isSelected = active?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className={`w-full rounded-md border p-3 text-left text-sm transition-colors ${
                      isSelected ? "border-[#0D4F4B] bg-[#0D4F4B]/5" : "hover:bg-muted/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium truncate">{t.subject}</span>
                      <Badge variant={t.status === "open" ? "warning" : t.status === "resolved" ? "success" : "muted"}>
                        {t.status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t.category} | {t.priority} | {new Date(t.createdAt).toLocaleDateString()}
                    </p>
                  </button>
                );
              })}
            </CardContent>
          </Card>

          {active && (
            <Card className="lg:col-span-2 border-[#E2E5E1]">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">{active.subject}</CardTitle>
                    <CardDescription>
                      Opened by {active.createdBy} on {new Date(active.createdAt).toLocaleString()}
                    </CardDescription>
                  </div>
                  <div className="flex gap-1.5">
                    <Badge variant="outline">{active.category}</Badge>
                    <Badge variant="secondary">{active.priority}</Badge>
                    <Badge variant={active.status === "open" ? "warning" : "success"}>{active.status}</Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                  {active.messages.map((m) => (
                    <div key={m.id} className="rounded-md border p-3 text-sm">
                      <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
                        <span className="font-medium text-foreground">{m.authorName}</span>
                        <span>{new Date(m.at).toLocaleString()}</span>
                      </div>
                      <p className="whitespace-pre-wrap">{m.body}</p>
                    </div>
                  ))}
                </div>

                <div className="space-y-2 border-t pt-4">
                  <Label htmlFor="tk-reply">Reply to thread</Label>
                  <Textarea
                    id="tk-reply"
                    rows={3}
                    placeholder="Write your reply..."
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                  />
                  <Button
                    size="sm"
                    className="bg-[#0D4F4B] hover:bg-[#0B2E2B]"
                    disabled={!replyBody.trim() || sendReply.isPending}
                    onClick={() => sendReply.mutate({ id: active.id, body: replyBody.trim() })}
                  >
                    <Send className="mr-1.5 h-3.5 w-3.5" />
                    {sendReply.isPending ? "Sending..." : "Send reply"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New support ticket</DialogTitle>
            <DialogDescription>Send a question or issue directly to Kivi Health platform support.</DialogDescription>
          </DialogHeader>
          <form onSubmit={onCreate} className="space-y-4 py-2">
            {errors._form && <p className="text-sm text-destructive">{errors._form}</p>}
            <div>
              <Label htmlFor="tk-subj">Subject *</Label>
              <Input id="tk-subj" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
              {errors.subject && <p className="mt-1 text-xs text-destructive">{errors.subject}</p>}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="tk-cat">Category</Label>
                <select
                  id="tk-cat"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value as TicketCategory })}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                >
                  <option value="question">Question</option>
                  <option value="bug">Bug report</option>
                  <option value="billing">Billing</option>
                  <option value="integrations">Integrations</option>
                  <option value="feature_request">Feature request</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <Label htmlFor="tk-pri">Priority</Label>
                <select
                  id="tk-pri"
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value as TicketPriority })}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                >
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
            </div>
            <div>
              <Label htmlFor="tk-body">Details *</Label>
              <Textarea id="tk-body" rows={4} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
              {errors.body && <p className="mt-1 text-xs text-destructive">{errors.body}</p>}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" disabled={createTicket.isPending}>
                {createTicket.isPending ? "Submitting..." : "Submit ticket"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
