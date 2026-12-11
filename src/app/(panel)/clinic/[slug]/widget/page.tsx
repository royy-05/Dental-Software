"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { z } from "zod";
import { AlertCircle, Check, CheckCircle2, Circle, Copy, ExternalLink, Globe, Shield } from "lucide-react";
import { RequireClinicPermission } from "@/components/shared/guards";
import { useClinicContext } from "@/components/clinic/shell";
import { useWidgetSettings } from "@/lib/api/clinic";
import { api, errorMessage } from "@/lib/api/client";
import { qk, useApiMutation } from "@/lib/api/session";
import { safeBrandColor } from "@/components/widget/contrast";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

const widgetSchema = z.object({
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Enter a valid 6-digit hex color"),
  logoUrl: z.string().trim().max(2048).default(""),
  welcomeText: z.string().trim().max(2000).default(""),
  aboutText: z.string().trim().max(1000, "About text must be at most 1000 characters").default(""),
  minNoticeHours: z.coerce.number().int().min(0).max(720),
  bookingWindowDays: z.coerce.number().int().min(1).max(730),
  autoConfirm: z.boolean(),
  allowNewPatients: z.boolean(),
  requireInsurance: z.boolean(),
  policyText: z.string().trim().max(10000).default(""),
  cutoffHours: z.coerce.number().int().min(0).max(720),
  bookingPageEnabled: z.boolean(),
  widgetEnabled: z.boolean(),
  showPrices: z.boolean(),
  showBios: z.boolean(),
  allowedOriginsText: z.string().default(""),
});

export default function ClinicWidgetPage() {
  return (
    <RequireClinicPermission perm="settings:manage">
      <WidgetContent />
    </RequireClinicPermission>
  );
}

function WidgetContent() {
  const { clinicId, slug } = useClinicContext();
  const widgetQ = useWidgetSettings();

  const [form, setForm] = useState({
    primaryColor: "#0D4F4B",
    logoUrl: "",
    welcomeText: "",
    aboutText: "",
    minNoticeHours: 2,
    bookingWindowDays: 60,
    autoConfirm: true,
    allowNewPatients: true,
    requireInsurance: false,
    policyText: "",
    cutoffHours: 24,
    bookingPageEnabled: true,
    widgetEnabled: true,
    showPrices: true,
    showBios: true,
    allowedOriginsText: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!widgetQ.data) return;
    setForm({
      primaryColor: widgetQ.data.primaryColor,
      logoUrl: widgetQ.data.logoUrl,
      welcomeText: widgetQ.data.welcomeText,
      aboutText: widgetQ.data.aboutText,
      minNoticeHours: widgetQ.data.minNoticeHours,
      bookingWindowDays: widgetQ.data.bookingWindowDays,
      autoConfirm: widgetQ.data.autoConfirm,
      allowNewPatients: widgetQ.data.allowNewPatients,
      requireInsurance: widgetQ.data.requireInsurance,
      policyText: widgetQ.data.policyText,
      cutoffHours: widgetQ.data.cutoffHours,
      bookingPageEnabled: widgetQ.data.bookingPageEnabled,
      widgetEnabled: widgetQ.data.widgetEnabled,
      showPrices: widgetQ.data.showPrices,
      showBios: widgetQ.data.showBios,
      allowedOriginsText: (widgetQ.data.allowedOrigins ?? []).join("\n"),
    });
  }, [widgetQ.data]);

  const saveWidget = useApiMutation(
    (payload: Record<string, unknown>) =>
      api(`/api/clinics/${clinicId}/widget`, { method: "PUT", body: JSON.stringify(payload) }),
    { invalidate: [qk.clinicRes(clinicId, "widget"), qk.clinicRes(clinicId, "overview")], success: "Booking widget & page settings saved" },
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
    const allowedOrigins = parsed.data.allowedOriginsText
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const { allowedOriginsText: _ignored, ...rest } = parsed.data;
    try {
      await saveWidget.mutateAsync({ ...rest, allowedOrigins });
    } catch (err) {
      setErrors({ _form: errorMessage(err) });
    }
  }

  async function copy(key: string, value: string) {
    await navigator.clipboard.writeText(value).catch(() => undefined);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  }

  if (widgetQ.isLoading) return <LoadingState label="Loading widget configuration..." />;
  if (widgetQ.isError || !widgetQ.data) return <ErrorState error={widgetQ.error} onRetry={() => widgetQ.refetch()} />;

  const d = widgetQ.data;
  const colorCheck = safeBrandColor(form.primaryColor);
  const contrastFallback = colorCheck !== form.primaryColor;
  const checks = [
    { label: "Active location added", done: d.setupChecks.hasLocation, href: `/clinic/${slug}/locations` },
    { label: "Active online provider with working hours", done: d.setupChecks.hasProviderWithHours, href: `/clinic/${slug}/schedule` },
    { label: "Active online visit reason linked to provider", done: d.setupChecks.hasLinkedReason, href: `/clinic/${slug}/reasons` },
    { label: "Widget enabled", done: d.setupChecks.widgetEnabled, href: "" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Booking widget & public page"
        description="Go live with your clinic's /book/[slug] page and /embed.js widget."
        actions={
          <div className="flex items-center gap-2">
            <Badge variant={d.widgetLive ? "success" : "warning"}>{d.widgetLive ? "Widget live" : "Not live yet"}</Badge>
            <Button asChild size="sm" variant="outline">
              <Link href={`/book/${d.slug}`} target="_blank">
                <ExternalLink className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                Open /book/{d.slug}
              </Link>
            </Button>
          </div>
        }
      />

      {!d.widgetLive && (
        <Card className="border-amber-300 bg-amber-50/70">
          <CardHeader className="py-4">
            <CardTitle className="text-sm flex items-center gap-2 text-amber-950">
              <AlertCircle className="h-4 w-4" aria-hidden />
              What blocks going live
            </CardTitle>
            <CardDescription className="text-amber-900">
              Complete each check below so patients can see slots and book online.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2 pb-4">
            {checks.map((c) => (
              <div key={c.label} className="flex items-center justify-between rounded-md border border-amber-200 bg-white px-3 py-2 text-xs">
                <div className="flex items-center gap-2">
                  {c.done ? <CheckCircle2 className="h-4 w-4 text-emerald-700" /> : <Circle className="h-4 w-4 text-amber-600" />}
                  <span>{c.label}</span>
                </div>
                {!c.done && c.href && (
                  <Link href={c.href} className="font-medium text-[#0D4F4B] underline">
                    Fix
                  </Link>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <form onSubmit={onSubmit} className="space-y-6 lg:col-span-7">
          {errors._form && <div className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{errors._form}</div>}

          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base">Public booking page & visibility</CardTitle>
              <CardDescription>Control /book/{d.slug}, About section, pricing visibility, and provider bios.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="flex items-center justify-between rounded-md border px-3 py-2">
                  <Label htmlFor="w-en">Enable booking widget</Label>
                  <Switch id="w-en" checked={form.widgetEnabled} onCheckedChange={(v) => setForm({ ...form, widgetEnabled: v })} />
                </div>
                <div className="flex items-center justify-between rounded-md border px-3 py-2">
                  <Label htmlFor="w-pg">Enable /book/{d.slug} page</Label>
                  <Switch id="w-pg" checked={form.bookingPageEnabled} onCheckedChange={(v) => setForm({ ...form, bookingPageEnabled: v })} />
                </div>
                <div className="flex items-center justify-between rounded-md border px-3 py-2">
                  <Label htmlFor="w-pr">Show visit reason prices</Label>
                  <Switch id="w-pr" checked={form.showPrices} onCheckedChange={(v) => setForm({ ...form, showPrices: v })} />
                </div>
                <div className="flex items-center justify-between rounded-md border px-3 py-2">
                  <Label htmlFor="w-bio">Show provider bios</Label>
                  <Switch id="w-bio" checked={form.showBios} onCheckedChange={(v) => setForm({ ...form, showBios: v })} />
                </div>
              </div>

              <div>
                <Label htmlFor="w-about">About text on booking page (max 1000 chars)</Label>
                <Textarea id="w-about" rows={3} maxLength={1000} value={form.aboutText} onChange={(e) => setForm({ ...form, aboutText: e.target.value })} />
                {errors.aboutText && <p className="mt-1 text-xs text-destructive">{errors.aboutText}</p>}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="w-color">Brand color</Label>
                  <div className="mt-1 flex items-center gap-2">
                    <Input id="w-color" type="color" className="h-9 w-16 p-1" value={form.primaryColor} onChange={(e) => setForm({ ...form, primaryColor: e.target.value })} />
                    <Input value={form.primaryColor} onChange={(e) => setForm({ ...form, primaryColor: e.target.value })} className="font-mono" />
                  </div>
                  {contrastFallback && (
                    <p className="mt-1 text-xs text-amber-700">Low contrast on white buttons; widget falls back to #0D4F4B for accessibility.</p>
                  )}
                </div>
                <div>
                  <Label htmlFor="w-logo">Logo URL</Label>
                  <Input id="w-logo" placeholder="https://..." value={form.logoUrl} onChange={(e) => setForm({ ...form, logoUrl: e.target.value })} />
                </div>
              </div>

              <div>
                <Label htmlFor="w-welcome">Widget welcome text</Label>
                <Textarea id="w-welcome" rows={2} value={form.welcomeText} onChange={(e) => setForm({ ...form, welcomeText: e.target.value })} />
              </div>
            </CardContent>
          </Card>

          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base">Booking rules & framing security</CardTitle>
              <CardDescription>Notice window, cancellation/reschedule cutoff hours, and allowed embed websites (CSP frame-ancestors).</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <Label htmlFor="w-notice">Min notice (h)</Label>
                  <Input id="w-notice" type="number" min={0} max={720} value={form.minNoticeHours} onChange={(e) => setForm({ ...form, minNoticeHours: Number(e.target.value) })} />
                </div>
                <div>
                  <Label htmlFor="w-win">Max days ahead</Label>
                  <Input id="w-win" type="number" min={1} max={730} value={form.bookingWindowDays} onChange={(e) => setForm({ ...form, bookingWindowDays: Number(e.target.value) })} />
                </div>
                <div>
                  <Label htmlFor="w-cut">Cancel/reschedule cutoff (h)</Label>
                  <Input id="w-cut" type="number" min={0} max={720} value={form.cutoffHours} onChange={(e) => setForm({ ...form, cutoffHours: Number(e.target.value) })} />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between rounded-md border px-3 py-2">
                  <Label htmlFor="w-auto">Auto-confirm online bookings</Label>
                  <Switch id="w-auto" checked={form.autoConfirm} onCheckedChange={(v) => setForm({ ...form, autoConfirm: v })} />
                </div>
                <div className="flex items-center justify-between rounded-md border px-3 py-2">
                  <Label htmlFor="w-new">Allow new patients online</Label>
                  <Switch id="w-new" checked={form.allowNewPatients} onCheckedChange={(v) => setForm({ ...form, allowNewPatients: v })} />
                </div>
                <div className="flex items-center justify-between rounded-md border px-3 py-2">
                  <Label htmlFor="w-ins">Require insurance selection step</Label>
                  <Switch id="w-ins" checked={form.requireInsurance} onCheckedChange={(v) => setForm({ ...form, requireInsurance: v })} />
                </div>
              </div>

              <div>
                <Label htmlFor="w-origins" className="flex items-center gap-1.5">
                  <Shield className="h-3.5 w-3.5 text-[#0D4F4B]" aria-hidden />
                  Allowed websites (HTTPS origins, one per line)
                </Label>
                <Textarea
                  id="w-origins"
                  rows={3}
                  placeholder="https://myclinic.com&#10;https://www.myclinic.com"
                  value={form.allowedOriginsText}
                  onChange={(e) => setForm({ ...form, allowedOriginsText: e.target.value })}
                  className="mt-1 font-mono text-xs"
                />
                <p className="mt-1 text-xs text-muted-foreground">Only listed HTTPS websites (and your platform host) can iframe /widget/{d.slug}.</p>
              </div>

              <div>
                <Label htmlFor="w-policy">Cancellation & reschedule policy text</Label>
                <Textarea id="w-policy" rows={2} value={form.policyText} onChange={(e) => setForm({ ...form, policyText: e.target.value })} />
              </div>

              <Button type="submit" className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" disabled={saveWidget.isPending}>
                {saveWidget.isPending ? "Saving..." : "Save settings"}
              </Button>
            </CardContent>
          </Card>
        </form>

        <div className="space-y-6 lg:col-span-5">
          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Globe className="h-4 w-4 text-[#0D4F4B]" />
                Links & embed snippets
              </CardTitle>
              <CardDescription>Copy your booking URL or website embed script tag.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <div className="flex items-center justify-between">
                  <Label className="text-xs">Public booking page link</Label>
                  <Button type="button" size="sm" variant="ghost" onClick={() => copy("link", d.bookingUrl)}>
                    {copiedKey === "link" ? <Check className="mr-1 h-3.5 w-3.5" /> : <Copy className="mr-1 h-3.5 w-3.5" />}
                    {copiedKey === "link" ? "Copied" : "Copy"}
                  </Button>
                </div>
                <Input readOnly className="mt-1 font-mono text-xs bg-muted" value={d.bookingUrl} />
              </div>

              <Tabs defaultValue="inline">
                <TabsList className="grid w-full grid-cols-3">
                  <TabsTrigger value="inline">Inline</TabsTrigger>
                  <TabsTrigger value="popup">Popup</TabsTrigger>
                  <TabsTrigger value="button">Button</TabsTrigger>
                </TabsList>
                {[
                  { k: "inline", code: d.inlineScript },
                  { k: "popup", code: d.popupScript },
                  { k: "button", code: d.buttonScript },
                ].map((tab) => (
                  <TabsContent key={tab.k} value={tab.k} className="space-y-2">
                    <div className="flex justify-end">
                      <Button type="button" size="sm" variant="outline" onClick={() => copy(tab.k, tab.code)}>
                        {copiedKey === tab.k ? <Check className="mr-1 h-3.5 w-3.5" /> : <Copy className="mr-1 h-3.5 w-3.5" />}
                        {copiedKey === tab.k ? "Copied snippet" : "Copy snippet"}
                      </Button>
                    </div>
                    <pre className="overflow-x-auto rounded-md border bg-muted p-3 font-mono text-[11px] whitespace-pre-wrap">{tab.code}</pre>
                  </TabsContent>
                ))}
              </Tabs>
            </CardContent>
          </Card>

          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base">Live widget preview</CardTitle>
              <CardDescription>Renders {d.widgetPreviewUrl} as patients see it.</CardDescription>
            </CardHeader>
            <CardContent className="p-2">
              <iframe
                src={d.widgetPreviewUrl}
                title="Live widget preview"
                className="h-[520px] w-full rounded-md border bg-white"
              />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
