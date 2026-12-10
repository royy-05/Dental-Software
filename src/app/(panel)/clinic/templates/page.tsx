"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Bold, Italic, Link2, Mail, RotateCcw, Save, Send } from "lucide-react";
import type { MessageTemplate, TemplateEvent } from "@/types";
import { TEMPLATE_EVENT_LABELS } from "@/types";
import { api } from "@/lib/api/client";
import { clinicPath, useTemplates } from "@/lib/api/clinic";
import { qk, useApiMutation, useCurrentUser } from "@/lib/api/session";
import { renderTemplate, templateVars } from "@/lib/notify";
import { nowInZone, toWall } from "@/lib/time";
import { RequirePermission } from "@/components/shared/guards";
import { PageHeader } from "@/components/shared/page-header";
import { ListState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useClinicConfig } from "@/components/config/common";
import { insertAt, renderRichText, sampleAppointment, wrapSelection } from "@/components/config/template-preview";

const PLACEHOLDERS = ["{{patient_name}}", "{{practice_name}}", "{{rfv_name}}", "{{apt_date}}", "{{start_time}}", "{{provider_name}}", "{{reschedule_link}}"];

const EVENTS = Object.keys(TEMPLATE_EVENT_LABELS) as TemplateEvent[];

function TemplatesModule() {
  const { clinic, clinicId, reasons, providers } = useClinicConfig();
  const tq = useTemplates();
  const templates = useMemo(() => tq.data ?? [], [tq.data]);
  const user = useCurrentUser();
  const base = clinicPath(clinicId, "/templates");
  const invalidate = [qk.clinicRes(clinicId, "templates"), qk.clinicRes(clinicId, "messages")];
  const patch = useApiMutation(({ id, body }: { id: string; body: { subject?: string; body?: string; enabled?: boolean }; msg: string }) => api<MessageTemplate>(`${base}/${id}`, { method: "PATCH", body }), { invalidate, success: (_r, v) => v.msg });
  const resetMut = useApiMutation((id: string) => api<MessageTemplate>(`${base}/${id}/reset`, { method: "POST" }), {
    invalidate,
    success: "Reset to the platform default",
    onSuccess: (t) => {
      setSubject(t.subject);
      setBody(t.body);
    },
  });
  const testMut = useApiMutation(({ id }: { id: string; to: string }) => api(`${base}/${id}/test`, { method: "POST" }), {
    invalidate,
    success: (_r, v) => `Test email queued to ${v.to}`,
  });
  const [event, setEvent] = useState<TemplateEvent>("booked_new");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  const find = (e: TemplateEvent) => templates.find((t) => t.event === e && t.channel === "email");
  const current = find(event);
  const currentId = current?.id;
  const currentSubject = current?.subject;
  const currentBody = current?.body;

  useEffect(() => {
    setSubject(currentSubject ?? "");
    setBody(currentBody ?? "");
  }, [currentId, currentSubject, currentBody]);

  const vars = useMemo(() => {
    if (!clinic) return {} as Record<string, string>;
    const start = toWall(new Date(nowInZone(clinic.timeZone).setHours(24 + 10, 30, 0, 0)));
    const appt = sampleAppointment(clinicId, reasons[0]?.id ?? "", providers[0]?.id ?? "", start);
    return templateVars(clinic, appt, reasons[0], providers[0], typeof window !== "undefined" ? window.location.origin : undefined);
  }, [clinic, clinicId, reasons, providers]);

  if (!clinic) return null;
  const dirty = !!current && (current.subject !== subject || current.body !== body);
  const renderedBody = renderTemplate(body, vars);

  const apply = (fn: (v: string, s: number, e: number) => { value: string; caret: number }) => {
    const el = ref.current;
    const s = el?.selectionStart ?? body.length;
    const e = el?.selectionEnd ?? body.length;
    const r = fn(body, s, e);
    setBody(r.value);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(r.caret, r.caret);
    });
  };

  const save = () => {
    if (!current) return;
    if (!subject.trim()) return void toast.error("Email templates need a subject.");
    if (!body.trim()) return void toast.error("The message can't be empty.");
    patch.mutate({ id: current.id, body: { subject, body }, msg: "Template saved" });
  };

  const toggle = (t: MessageTemplate, v: boolean) => patch.mutate({ id: t.id, body: { enabled: v }, msg: `${TEMPLATE_EVENT_LABELS[t.event]} email ${v ? "on" : "off"}` });

  const reset = () => current && resetMut.mutate(current.id);

  const sendTest = () => {
    if (!current) return;
    if (dirty) return void toast.error("Save the template first, then send a test.");
    const to = user?.email ?? clinic.email;
    testMut.mutate({ id: current.id, to });
  };

  return (
    <>
      <PageHeader title="Templates" description="Email notifications sent for booking lifecycle events. Placeholders fill in automatically." />
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <Card className="self-start">
          <CardHeader>
            <CardTitle>Events</CardTitle>
            <CardDescription>Turn email notifications on or off per event.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <ListState items={EVENTS} loading={tq.isLoading} emptyTitle="No templates">
              {(list) => (
                <ul className="divide-y border-t">
                  {list.map((e) => {
                    const em = find(e);
                    return (
                      <li key={e} className={e === event ? "flex items-center gap-2 bg-secondary/50 px-4 py-2" : "flex items-center gap-2 px-4 py-2"}>
                        <button type="button" className="flex-1 text-left text-sm font-medium hover:underline" aria-current={e === event} onClick={() => setEvent(e)}>
                          {TEMPLATE_EVENT_LABELS[e]}
                        </button>
                        {em && (
                          <span className="flex items-center gap-1" title="Email on/off">
                            <Mail className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                            <Switch className="scale-75" aria-label={`${TEMPLATE_EVENT_LABELS[e]} email`} checked={em.enabled} onCheckedChange={(v) => toggle(em, v)} />
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </ListState>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>{TEMPLATE_EVENT_LABELS[event]}</CardTitle>
              <CardDescription>
                {current ? (current.enabled ? <Badge variant="success">On</Badge> : <Badge variant="muted">Off</Badge>) : null} Editing email template.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid gap-4">
            {!current ? (
              <p className="text-sm text-muted-foreground">No template for this event yet.</p>
            ) : (
              <>
                <div className="grid gap-1.5">
                  <Label htmlFor="tpl-subject">Subject</Label>
                  <Input id="tpl-subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="tpl-body">Message</Label>
                  <div className="flex gap-1 rounded-t-md border border-b-0 bg-muted/50 p-1" role="toolbar" aria-label="Formatting">
                    <Button type="button" variant="ghost" size="xs" aria-label="Bold" onClick={() => apply((v, s, e) => wrapSelection(v, s, e, "**"))}><Bold /></Button>
                    <Button type="button" variant="ghost" size="xs" aria-label="Italic" onClick={() => apply((v, s, e) => wrapSelection(v, s, e, "_"))}><Italic /></Button>
                    <Button type="button" variant="ghost" size="xs" aria-label="Link" onClick={() => apply((v, s, e) => wrapSelection(v, s, e, "[", "](https://)", "link text"))}><Link2 /></Button>
                  </div>
                  <Textarea id="tpl-body" ref={ref} rows={9} className="rounded-t-none" value={body} onChange={(e) => setBody(e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                  <p className="text-sm font-medium">Insert placeholder</p>
                  <div className="flex flex-wrap gap-1.5">
                    {PLACEHOLDERS.map((p) => (
                      <Button key={p} type="button" variant="secondary" size="xs" className="font-mono" onClick={() => apply((v, s, e) => insertAt(v, s, e, p))}>
                        {p}
                      </Button>
                    ))}
                  </div>
                </div>
                <section aria-labelledby="preview-h" className="grid gap-2">
                  <h3 id="preview-h" className="text-sm font-medium">Preview (sample patient)</h3>
                  <div className="rounded-md border bg-white p-4 text-sm">
                    <p className="mb-2 border-b pb-2 font-semibold">{renderTemplate(subject, vars)}</p>
                    <div dangerouslySetInnerHTML={{ __html: renderRichText(renderedBody) }} />
                  </div>
                </section>
                <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
                  <Button variant="ghost" onClick={reset} disabled={!current || current.clinicId === null}><RotateCcw /> Reset to default</Button>
                  <Button variant="outline" onClick={sendTest} disabled={testMut.isPending}><Send /> Send test</Button>
                  <Button onClick={save} disabled={!dirty}><Save /> Save template</Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

export default function TemplatesPage() {
  return (
    <RequirePermission perm="templates:manage">
      <TemplatesModule />
    </RequirePermission>
  );
}
