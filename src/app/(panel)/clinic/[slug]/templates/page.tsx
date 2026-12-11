"use client";

import { useEffect, useMemo, useState } from "react";
import { Mail, MessageSquare, RotateCcw, Send } from "lucide-react";
import { RequireClinicPermission } from "@/components/shared/guards";
import { useClinicContext } from "@/components/clinic/shell";
import { useTemplates } from "@/lib/api/clinic";
import { api } from "@/lib/api/client";
import { qk, useApiMutation } from "@/lib/api/session";
import { renderTemplate } from "@/lib/notify";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

const LABELS: Record<string, string> = {
  booking_verification_code: "Email verification code",
  booking_confirmed: "Booking confirmed",
  booking_pending: "Booking pending approval",
  booking_approved: "Booking approved",
  booking_rescheduled: "Booking rescheduled",
  booking_cancelled: "Booking cancelled",
  booking_reminder: "Reminder (24h before)",
  clinic_new_booking: "Clinic new booking alert",
  clinic_booking_changed: "Clinic change / cancel alert",
};

const VARIABLES = [
  "{{patient_name}}",
  "{{clinic_name}}",
  "{{reason}}",
  "{{date}}",
  "{{time}}",
  "{{provider}}",
  "{{location}}",
  "{{manage_link}}",
  "{{dashboard_link}}",
  "{{code}}",
  "{{change_summary}}",
];

export default function ClinicTemplatesPage() {
  return (
    <RequireClinicPermission perm="templates:manage">
      <TemplatesContent />
    </RequireClinicPermission>
  );
}

function TemplatesContent() {
  const { clinicId, clinicName } = useClinicContext();
  const tplQ = useTemplates();
  const [selectedId, setSelectedId] = useState<string>("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [enabled, setEnabled] = useState(true);

  const list = useMemo(() => tplQ.data ?? [], [tplQ.data]);
  const activeTpl = useMemo(() => list.find((t) => t.id === selectedId) ?? list[0], [list, selectedId]);

  useEffect(() => {
    if (!activeTpl) return;
    setSelectedId(activeTpl.id);
    setSubject(activeTpl.subject);
    setBody(activeTpl.body);
    setEnabled(activeTpl.enabled);
  }, [activeTpl]);

  const saveTpl = useApiMutation(
    () =>
      api(`/api/clinics/${clinicId}/templates/${activeTpl!.id}`, {
        method: "PATCH",
        body: JSON.stringify({ subject, body, enabled }),
      }),
    { invalidate: [qk.clinicRes(clinicId, "templates")], success: "Template saved" },
  );

  const resetTpl = useApiMutation(
    () => api(`/api/clinics/${clinicId}/templates/${activeTpl!.id}/reset`, { method: "POST" }),
    { invalidate: [qk.clinicRes(clinicId, "templates")], success: "Template reset to platform default" },
  );

  const testTpl = useApiMutation(
    () => api(`/api/clinics/${clinicId}/templates/${activeTpl!.id}/test`, { method: "POST" }),
    { success: "Test email queued to your account email" },
  );

  const sampleVars: Record<string, string> = {
    patient_name: "Alex Patient",
    clinic_name: clinicName,
    reason: "Dental Consultation",
    date: "Mon, Nov 16, 2026",
    time: "10:00",
    provider: "Dr. Amina Al Mansoor",
    location: "Main Clinic Branch",
    manage_link: "https://example.com/book/clinic/manage/sample",
    dashboard_link: "https://example.com/clinic/clinic/appointments",
    code: "482913",
    change_summary: "Rescheduled to Mon, Nov 16 at 10:00",
  };

  if (tplQ.isLoading) return <LoadingState label="Loading email templates..." />;
  if (tplQ.isError) return <ErrorState error={tplQ.error} onRetry={() => tplQ.refetch()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Templates"
        description="Customize patient appointment emails, preview variables, and send a test email to yourself."
      />

      <Card className="border-[#E2E5E1] bg-muted/30">
        <CardHeader className="flex flex-row items-center justify-between py-4">
          <div className="flex items-center gap-3">
            <MessageSquare className="h-5 w-5 text-muted-foreground" aria-hidden />
            <div>
              <CardTitle className="text-sm">SMS and WhatsApp templates</CardTitle>
              <CardDescription>Patient notifications currently send by email only.</CardDescription>
            </div>
          </div>
          <Badge variant="secondary">Coming later</Badge>
        </CardHeader>
      </Card>

      {list.length === 0 ? (
        <Card className="border-[#E2E5E1]">
          <CardContent className="p-0">
            <EmptyState icon={Mail} title="No email templates found" description="Default email templates will populate automatically." />
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base">Email triggers</CardTitle>
              <CardDescription>Select a trigger to customize.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {list.map((t) => {
                const isSelected = activeTpl?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className={`w-full flex items-center justify-between rounded-md border px-3 py-2.5 text-left text-sm transition-colors ${
                      isSelected ? "border-[#0D4F4B] bg-[#0D4F4B]/5 font-medium" : "hover:bg-muted/50"
                    }`}
                  >
                    <span>{LABELS[t.event] ?? t.event}</span>
                    <div className="flex items-center gap-1.5">
                      {t.clinicId ? <Badge variant="info">Custom</Badge> : <Badge variant="muted">Default</Badge>}
                    </div>
                  </button>
                );
              })}
            </CardContent>
          </Card>

          {activeTpl && (
            <Card className="lg:col-span-2 border-[#E2E5E1]">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">{LABELS[activeTpl.event] ?? activeTpl.event}</CardTitle>
                  <CardDescription>Supported variables: {VARIABLES.join(" ")}</CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Label htmlFor="tpl-en" className="text-xs">
                    Enabled
                  </Label>
                  <Switch id="tpl-en" checked={enabled} onCheckedChange={setEnabled} />
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label htmlFor="tpl-subj">Subject line</Label>
                  <Input id="tpl-subj" value={subject} onChange={(e) => setSubject(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="tpl-body">Plain-text / email body</Label>
                  <Textarea id="tpl-body" rows={7} value={body} onChange={(e) => setBody(e.target.value)} />
                </div>

                <div className="rounded-md border bg-muted/30 p-3 space-y-1.5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Live preview</p>
                  <p className="text-sm font-medium">{renderTemplate(subject, sampleVars)}</p>
                  <p className="text-sm whitespace-pre-wrap text-muted-foreground">{renderTemplate(body, sampleVars)}</p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
                  <div className="flex flex-wrap gap-2">
                    {activeTpl.clinicId && (
                      <Button variant="outline" size="sm" onClick={() => resetTpl.mutate()} disabled={resetTpl.isPending}>
                        <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                        Reset to default
                      </Button>
                    )}
                    <Button variant="outline" size="sm" onClick={() => testTpl.mutate()} disabled={testTpl.isPending}>
                      <Send className="mr-1.5 h-3.5 w-3.5" />
                      {testTpl.isPending ? "Queueing..." : "Send test email to self"}
                    </Button>
                  </div>
                  <Button
                    size="sm"
                    className="bg-[#0D4F4B] hover:bg-[#0B2E2B]"
                    onClick={() => saveTpl.mutate()}
                    disabled={saveTpl.isPending}
                  >
                    {saveTpl.isPending ? "Saving..." : "Save template"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
