"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { Check, Copy, Globe, Info } from "lucide-react";
import { RequireClinicPermission } from "@/components/shared/guards";
import { useClinicContext } from "@/components/clinic/shell";
import { useWidgetSettings } from "@/lib/api/clinic";
import { api, errorMessage } from "@/lib/api/client";
import { qk, useApiMutation } from "@/lib/api/session";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

const widgetSchema = z.object({
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Enter a valid 6-digit hex color"),
  logoUrl: z.string().trim().max(2048).default(""),
  welcomeText: z.string().trim().max(2000).default(""),
  minNoticeHours: z.coerce.number().int().min(0).max(720),
  bookingWindowDays: z.coerce.number().int().min(1).max(730),
  autoConfirm: z.boolean(),
  allowNewPatients: z.boolean(),
  requireInsurance: z.boolean(),
  policyText: z.string().trim().max(10000).default(""),
  cancellationWindowHours: z.coerce.number().int().min(0).max(720),
});

type WidgetForm = z.infer<typeof widgetSchema>;

export default function ClinicWidgetPage() {
  return (
    <RequireClinicPermission perm="settings:manage">
      <WidgetContent />
    </RequireClinicPermission>
  );
}

function WidgetContent() {
  const { clinicId } = useClinicContext();
  const widgetQ = useWidgetSettings();

  const [form, setForm] = useState<WidgetForm>({
    primaryColor: "#0D4F4B",
    logoUrl: "",
    welcomeText: "",
    minNoticeHours: 2,
    bookingWindowDays: 60,
    autoConfirm: true,
    allowNewPatients: true,
    requireInsurance: true,
    policyText: "",
    cancellationWindowHours: 24,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [copiedScript, setCopiedScript] = useState(false);

  useEffect(() => {
    if (!widgetQ.data) return;
    setForm({
      primaryColor: widgetQ.data.primaryColor,
      logoUrl: widgetQ.data.logoUrl,
      welcomeText: widgetQ.data.welcomeText,
      minNoticeHours: widgetQ.data.minNoticeHours,
      bookingWindowDays: widgetQ.data.bookingWindowDays,
      autoConfirm: widgetQ.data.autoConfirm,
      allowNewPatients: widgetQ.data.allowNewPatients,
      requireInsurance: widgetQ.data.requireInsurance,
      policyText: widgetQ.data.policyText,
      cancellationWindowHours: widgetQ.data.cancellationWindowHours,
    });
  }, [widgetQ.data]);

  const saveWidget = useApiMutation(
    (payload: WidgetForm) => api(`/api/clinics/${clinicId}/widget`, { method: "PUT", body: JSON.stringify(payload) }),
    { invalidate: [qk.clinicRes(clinicId, "widget"), qk.clinicRes(clinicId, "overview")], success: "Booking widget settings saved" },
  );

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = widgetSchema.safeParse(form);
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
      await saveWidget.mutateAsync(parsed.data);
    } catch (err) {
      setErrors({ _form: errorMessage(err) });
    }
  }

  if (widgetQ.isLoading) return <LoadingState label="Loading widget configuration..." />;
  if (widgetQ.isError || !widgetQ.data) return <ErrorState error={widgetQ.error} onRetry={() => widgetQ.refetch()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Booking widget"
        description="Configure branding, booking rules, and cancellation policy for your patient booking flow."
      />

      {!widgetQ.data.widgetLive && (
        <div className="flex items-start gap-3 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <div>
            <p className="font-medium">Goes live when the booking widget launches</p>
            <p className="text-xs text-sky-900">
              You can configure all appearance and booking rules now. Public booking links and embed scripts will activate in the upcoming widget phase.
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <form onSubmit={onSubmit} className="space-y-6 lg:col-span-2">
          {errors._form && <p className="text-sm text-destructive">{errors._form}</p>}

          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base">Branding & welcome message</CardTitle>
              <CardDescription>Customize how your clinic appears in the booking widget.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="w-color">Brand color</Label>
                  <div className="mt-1 flex items-center gap-2">
                    <Input
                      id="w-color"
                      type="color"
                      className="h-9 w-16 p-1"
                      value={form.primaryColor}
                      onChange={(e) => setForm({ ...form, primaryColor: e.target.value })}
                    />
                    <Input
                      value={form.primaryColor}
                      onChange={(e) => setForm({ ...form, primaryColor: e.target.value })}
                      className="font-mono"
                    />
                  </div>
                  {errors.primaryColor && <p className="mt-1 text-xs text-destructive">{errors.primaryColor}</p>}
                </div>
                <div>
                  <Label htmlFor="w-logo">Logo URL</Label>
                  <Input
                    id="w-logo"
                    placeholder="https://..."
                    value={form.logoUrl}
                    onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="w-welcome">Welcome text</Label>
                <Textarea
                  id="w-welcome"
                  rows={2}
                  placeholder="Welcome to our clinic. Select your visit reason below..."
                  value={form.welcomeText}
                  onChange={(e) => setForm({ ...form, welcomeText: e.target.value })}
                />
              </div>
            </CardContent>
          </Card>

          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base">Booking rules & policies</CardTitle>
              <CardDescription>Control notice periods, confirmation mode, and patient eligibility.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <Label htmlFor="w-notice">Minimum notice (hours)</Label>
                  <Input
                    id="w-notice"
                    type="number"
                    min={0}
                    max={720}
                    value={form.minNoticeHours}
                    onChange={(e) => setForm({ ...form, minNoticeHours: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <Label htmlFor="w-window">Max days ahead</Label>
                  <Input
                    id="w-window"
                    type="number"
                    min={1}
                    max={730}
                    value={form.bookingWindowDays}
                    onChange={(e) => setForm({ ...form, bookingWindowDays: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <Label htmlFor="w-cancel">Cancel/reschedule window (h)</Label>
                  <Input
                    id="w-cancel"
                    type="number"
                    min={0}
                    max={720}
                    value={form.cancellationWindowHours}
                    onChange={(e) => setForm({ ...form, cancellationWindowHours: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between rounded-md border px-3 py-2">
                  <div>
                    <Label htmlFor="w-auto">Auto-confirm online bookings</Label>
                    <p className="text-xs text-muted-foreground">When off, requests enter Pending status for staff review.</p>
                  </div>
                  <Switch id="w-auto" checked={form.autoConfirm} onCheckedChange={(v) => setForm({ ...form, autoConfirm: v })} />
                </div>
                <div className="flex items-center justify-between rounded-md border px-3 py-2">
                  <Label htmlFor="w-new">Allow new patients</Label>
                  <Switch id="w-new" checked={form.allowNewPatients} onCheckedChange={(v) => setForm({ ...form, allowNewPatients: v })} />
                </div>
                <div className="flex items-center justify-between rounded-md border px-3 py-2">
                  <Label htmlFor="w-ins">Require insurance selection step</Label>
                  <Switch id="w-ins" checked={form.requireInsurance} onCheckedChange={(v) => setForm({ ...form, requireInsurance: v })} />
                </div>
              </div>

              <div>
                <Label htmlFor="w-policy">Cancellation & reschedule policy text</Label>
                <Textarea
                  id="w-policy"
                  rows={3}
                  value={form.policyText}
                  onChange={(e) => setForm({ ...form, policyText: e.target.value })}
                />
              </div>

              <Button type="submit" className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" disabled={saveWidget.isPending}>
                {saveWidget.isPending ? "Saving..." : "Save widget settings"}
              </Button>
            </CardContent>
          </Card>
        </form>

        <div className="space-y-6">
          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base flex items-center gap-2">
                  <Globe className="h-4 w-4 text-[#0D4F4B]" />
                  Embed & booking link
                </CardTitle>
                <Badge variant={widgetQ.data.widgetLive ? "success" : "secondary"}>
                  {widgetQ.data.widgetLive ? "Live" : "Coming next phase"}
                </Badge>
              </div>
              <CardDescription>Goes live when the booking widget launches.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label>Direct booking link</Label>
                <Input readOnly className="mt-1 font-mono text-xs bg-muted" value={`/book/${widgetQ.data.slug}`} />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <Label>Website embed snippet</Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      await navigator.clipboard.writeText(widgetQ.data.scriptTag);
                      setCopiedScript(true);
                      setTimeout(() => setCopiedScript(false), 2000);
                    }}
                  >
                    {copiedScript ? <Check className="mr-1 h-3.5 w-3.5" /> : <Copy className="mr-1 h-3.5 w-3.5" />}
                    {copiedScript ? "Copied" : "Copy"}
                  </Button>
                </div>
                <pre className="mt-1 overflow-x-auto rounded-md border bg-muted p-3 font-mono text-xs whitespace-pre-wrap">
                  {widgetQ.data.scriptTag}
                </pre>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
