"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { AlertTriangle, CreditCard, Download, Link2, ScrollText } from "lucide-react";
import { RequireClinicPermission, useCan } from "@/components/shared/guards";
import { useClinicContext } from "@/components/clinic/shell";
import { useClinicAudit, useClinicBilling } from "@/lib/api/clinic";
import { api, errorMessage } from "@/lib/api/client";
import { qk, useApiMutation, useClinicBundle } from "@/lib/api/session";
import { validateSlugError } from "@/lib/slugs";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { AuditEntry } from "@/types";

const profileSchema = z.object({
  name: z.string().trim().min(1, "Clinic name is required").max(120),
  logoUrl: z.string().trim().max(2048).default(""),
  email: z.string().trim().max(254).default(""),
  phone: z.string().trim().max(40).default(""),
  website: z.string().trim().max(500).default(""),
  address: z.string().trim().max(300).default(""),
  timeZone: z.string().trim().min(3).max(60),
  currency: z.enum(["AED", "INR", "USD"]),
  defaultLanguage: z.string().trim().min(2).max(10),
});

const TIME_ZONES = [
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Riyadh",
  "Europe/London",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "UTC",
];

export default function ClinicSettingsPage() {
  return (
    <RequireClinicPermission perm="settings:manage">
      <SettingsContent />
    </RequireClinicPermission>
  );
}

function SettingsContent() {
  const router = useRouter();
  const { clinicId, slug } = useClinicContext();
  const can = useCan();
  const canSlug = can("settings:slug");
  const canBilling = can("billing:view");
  const canAudit = can("audit:read");
  const canDeleteReq = can("settings:delete_request");

  const bundleQ = useClinicBundle(clinicId);
  const billingQ = useClinicBilling(canBilling);

  const [auditCat, setAuditCat] = useState("all");
  const [auditQuery, setAuditQuery] = useState("");
  const [auditPage, setAuditPage] = useState(1);
  const [auditDetail, setAuditDetail] = useState<AuditEntry | null>(null);
  const auditQ = useClinicAudit({ category: auditCat, q: auditQuery, page: auditPage, pageSize: 25 }, canAudit);

  const [form, setForm] = useState({
    name: "",
    logoUrl: "",
    email: "",
    phone: "",
    website: "",
    address: "",
    timeZone: "Asia/Dubai",
    currency: "AED" as "AED" | "INR" | "USD",
    defaultLanguage: "en",
  });
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const [nextSlug, setNextSlug] = useState(slug);
  const [slugErr, setSlugErr] = useState<string | null>(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [deleteErr, setDeleteErr] = useState<string | null>(null);

  useEffect(() => {
    const c = bundleQ.data?.clinic;
    if (!c) return;
    setForm({
      name: c.name,
      logoUrl: c.logoUrl ?? "",
      email: c.email ?? "",
      phone: c.phone ?? "",
      website: c.website ?? "",
      address: c.address ?? "",
      timeZone: c.timeZone || "Asia/Dubai",
      currency: (c.currency as "AED" | "INR" | "USD") || "AED",
      defaultLanguage: c.defaultLanguage || "en",
    });
    setNextSlug(c.slug);
  }, [bundleQ.data?.clinic]);

  const saveProfile = useApiMutation(
    (payload: typeof form) =>
      api(`/api/clinics/${clinicId}/profile`, { method: "PATCH", body: JSON.stringify(payload) }),
    {
      invalidate: [qk.clinicRes(clinicId, "bundle"), qk.clinicRes(clinicId, "overview"), qk.me],
      success: "Clinic profile saved",
    },
  );

  const changeSlug = useApiMutation(
    (s: string) =>
      api<{ slug: string }>(`/api/clinics/${clinicId}/slug`, { method: "PATCH", body: JSON.stringify({ slug: s }) }),
    {
      invalidate: [qk.me, qk.clinicRes(clinicId, "bundle")],
      success: "Clinic URL slug updated",
      onSuccess: (res) => {
        if (res.slug && res.slug !== slug) router.push(`/clinic/${res.slug}/settings`);
      },
    },
  );

  const requestDeletion = useApiMutation(
    (reason: string) =>
      api(`/api/clinics/${clinicId}/delete-request`, { method: "POST", body: JSON.stringify({ reason }) }),
    {
      invalidate: [qk.clinicRes(clinicId, "tickets")],
      success: "Deletion request sent to platform support",
      onSuccess: () => setDeleteReason(""),
    },
  );

  async function onProfileSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = profileSchema.safeParse(form);
    if (!parsed.success) {
      setProfileErr(parsed.error.issues[0]?.message ?? "Check profile fields");
      return;
    }
    setProfileErr(null);
    try {
      await saveProfile.mutateAsync(parsed.data);
    } catch (err) {
      setProfileErr(errorMessage(err));
    }
  }

  async function onSlugSubmit(e: React.FormEvent) {
    e.preventDefault();
    const clean = nextSlug.trim().toLowerCase();
    const validationErr = validateSlugError(clean);
    if (validationErr) {
      setSlugErr(validationErr);
      return;
    }
    setSlugErr(null);
    try {
      await changeSlug.mutateAsync(clean);
    } catch (err) {
      setSlugErr(errorMessage(err));
    }
  }

  async function onDeleteRequest(e: React.FormEvent) {
    e.preventDefault();
    if (deleteReason.trim().length < 5) {
      setDeleteErr("Please provide at least a short explanation for deleting this clinic.");
      return;
    }
    setDeleteErr(null);
    try {
      await requestDeletion.mutateAsync(deleteReason.trim());
    } catch (err) {
      setDeleteErr(errorMessage(err));
    }
  }

  if (bundleQ.isLoading) return <LoadingState label="Loading clinic settings..." />;
  if (bundleQ.isError) return <ErrorState error={bundleQ.error} onRetry={() => bundleQ.refetch()} />;

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Clinic profile, URL slug, plan and billing overview, audit trail, and workspace deletion." />

      <Tabs defaultValue="profile">
        <TabsList>
          <TabsTrigger value="profile">Profile</TabsTrigger>
          {canSlug && <TabsTrigger value="slug">URL slug</TabsTrigger>}
          {canBilling && <TabsTrigger value="billing">Plan & invoices</TabsTrigger>}
          {canAudit && <TabsTrigger value="audit">Audit log</TabsTrigger>}
          {canDeleteReq && <TabsTrigger value="danger">Danger zone</TabsTrigger>}
        </TabsList>

        <TabsContent value="profile">
          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base">Clinic profile</CardTitle>
              <CardDescription>Contact details, time zone, default currency (AED / INR / USD), and language.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={onProfileSubmit} className="space-y-4 max-w-2xl">
                {profileErr && <p className="text-sm text-destructive">{profileErr}</p>}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="st-name">Clinic name *</Label>
                    <Input id="st-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                  </div>
                  <div>
                    <Label htmlFor="st-logo">Logo URL</Label>
                    <Input id="st-logo" placeholder="https://..." value={form.logoUrl} onChange={(e) => setForm({ ...form, logoUrl: e.target.value })} />
                  </div>
                  <div>
                    <Label htmlFor="st-email">Contact email</Label>
                    <Input id="st-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                  </div>
                  <div>
                    <Label htmlFor="st-phone">Phone</Label>
                    <Input id="st-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                  </div>
                  <div>
                    <Label htmlFor="st-web">Website</Label>
                    <Input id="st-web" placeholder="https://..." value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
                  </div>
                  <div>
                    <Label htmlFor="st-tz">Time zone</Label>
                    <select
                      id="st-tz"
                      value={form.timeZone}
                      onChange={(e) => setForm({ ...form, timeZone: e.target.value })}
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                    >
                      {TIME_ZONES.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="st-cur">Currency</Label>
                    <select
                      id="st-cur"
                      value={form.currency}
                      onChange={(e) => setForm({ ...form, currency: e.target.value as "AED" | "INR" | "USD" })}
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                    >
                      <option value="AED">AED (UAE Dirham)</option>
                      <option value="INR">INR (Indian Rupee)</option>
                      <option value="USD">USD (US Dollar)</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="st-lang">Default language</Label>
                    <select
                      id="st-lang"
                      value={form.defaultLanguage}
                      onChange={(e) => setForm({ ...form, defaultLanguage: e.target.value })}
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                    >
                      <option value="en">English (en)</option>
                      <option value="ar">Arabic (ar)</option>
                      <option value="hi">Hindi (hi)</option>
                    </select>
                  </div>
                </div>
                <div>
                  <Label htmlFor="st-addr">Primary address</Label>
                  <Input id="st-addr" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
                </div>
                <Button type="submit" className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" disabled={saveProfile.isPending}>
                  {saveProfile.isPending ? "Saving..." : "Save profile"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {canSlug && (
          <TabsContent value="slug">
            <Card className="border-[#E2E5E1]">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-[#0D4F4B]" />
                  Clinic URL slug
                </CardTitle>
                <CardDescription>
                  Owner-only with identity re-authentication. Previous slugs automatically redirect to the new slug.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={onSlugSubmit} className="space-y-4 max-w-md">
                  {slugErr && <p className="text-sm text-destructive">{slugErr}</p>}
                  <div>
                    <Label htmlFor="st-slug">Workspace & booking slug</Label>
                    <Input
                      id="st-slug"
                      value={nextSlug}
                      onChange={(e) => setNextSlug(e.target.value.toLowerCase())}
                      placeholder="bright-smile-dubai"
                    />
                    <p className="mt-1 text-xs text-muted-foreground">Lowercase letters, numbers, and hyphens only.</p>
                  </div>
                  <Button type="submit" className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" disabled={changeSlug.isPending}>
                    {changeSlug.isPending ? "Updating..." : "Change clinic slug"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {canBilling && (
          <TabsContent value="billing" className="space-y-6">
            {billingQ.isLoading ? (
              <LoadingState label="Loading plan and invoices..." />
            ) : billingQ.isError || !billingQ.data ? (
              <ErrorState error={billingQ.error} onRetry={() => billingQ.refetch()} />
            ) : (
              <>
                <Card className="border-[#E2E5E1]">
                  <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        <CreditCard className="h-4 w-4 text-[#0D4F4B]" />
                        Subscription plan: {billingQ.data.plan?.name ?? "Custom"}
                      </CardTitle>
                      <CardDescription>Plans and billing records are managed by the platform team.</CardDescription>
                    </div>
                    <Badge variant="outline" className="capitalize">
                      {billingQ.data.clinicStatus}
                    </Badge>
                  </CardHeader>
                  {billingQ.data.plan && (
                    <CardContent className="text-sm text-muted-foreground space-y-1">
                      <p>{billingQ.data.plan.description}</p>
                      <p>
                        Limits: {billingQ.data.plan.limits.providers} providers, {billingQ.data.plan.limits.users} team users,{" "}
                        {billingQ.data.plan.limits.bookingsPerMonth} bookings/month.
                      </p>
                    </CardContent>
                  )}
                </Card>

                <Card className="border-[#E2E5E1]">
                  <CardHeader>
                    <CardTitle className="text-base">Invoices</CardTitle>
                    <CardDescription>Read-only billing history issued by Kivi Health.</CardDescription>
                  </CardHeader>
                  <CardContent className="p-0">
                    {billingQ.data.invoices.length === 0 ? (
                      <EmptyState title="No invoices yet" description="Platform-issued invoices for your clinic will appear here." />
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Invoice #</TableHead>
                            <TableHead>Amount</TableHead>
                            <TableHead>Due date</TableHead>
                            <TableHead>Status</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {billingQ.data.invoices.map((inv) => (
                            <TableRow key={inv.id}>
                              <TableCell className="font-mono text-xs font-medium">{inv.number}</TableCell>
                              <TableCell>
                                {inv.currency} {inv.amount}
                              </TableCell>
                              <TableCell className="text-xs">{inv.dueAt.slice(0, 10)}</TableCell>
                              <TableCell>
                                <Badge variant={inv.status === "paid" ? "success" : inv.status === "overdue" ? "danger" : "warning"}>
                                  {inv.status}
                                </Badge>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    )}
                  </CardContent>
                </Card>
              </>
            )}
          </TabsContent>
        )}

        {canAudit && (
          <TabsContent value="audit" className="space-y-4">
            <Card className="border-[#E2E5E1]">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base">Clinic audit log</CardTitle>
                  <CardDescription>Append-only activity history across bookings, team, patients, and settings.</CardDescription>
                </div>
                {clinicId && (
                  <Button asChild variant="outline" size="sm">
                    <a href={`/api/clinics/${clinicId}/audit?category=${auditCat}&q=${encodeURIComponent(auditQuery)}&format=csv`}>
                      <Download className="mr-2 h-4 w-4" />
                      Export CSV
                    </a>
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-3">
                  <Input
                    placeholder="Search actor, action, target..."
                    value={auditQuery}
                    onChange={(e) => {
                      setAuditQuery(e.target.value);
                      setAuditPage(1);
                    }}
                    className="max-w-xs"
                  />
                  <select
                    value={auditCat}
                    onChange={(e) => {
                      setAuditCat(e.target.value);
                      setAuditPage(1);
                    }}
                    className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                  >
                    <option value="all">All categories</option>
                    <option value="booking">Booking</option>
                    <option value="phi_access">Patient record access</option>
                    <option value="user">Team & auth</option>
                    <option value="settings">Settings</option>
                    <option value="template">Templates</option>
                    <option value="export">Exports</option>
                  </select>
                </div>

                {auditQ.isLoading ? (
                  <LoadingState label="Loading clinic audit log..." />
                ) : auditQ.isError || !auditQ.data ? (
                  <ErrorState error={auditQ.error} onRetry={() => auditQ.refetch()} />
                ) : auditQ.data.entries.length === 0 ? (
                  <EmptyState icon={ScrollText} title="No audit events match" description="Activity will appear here as actions take place." />
                ) : (
                  <>
                    <div className="overflow-x-auto rounded-md border">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Time</TableHead>
                            <TableHead>Actor</TableHead>
                            <TableHead>Category</TableHead>
                            <TableHead>Action</TableHead>
                            <TableHead>Target</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {auditQ.data.entries.map((entry) => (
                            <TableRow key={entry.id} className="cursor-pointer hover:bg-muted/40" onClick={() => setAuditDetail(entry)}>
                              <TableCell className="text-xs whitespace-nowrap">{new Date(entry.at).toLocaleString()}</TableCell>
                              <TableCell className="text-sm">{entry.actorName}</TableCell>
                              <TableCell>
                                <Badge variant="outline">{entry.category}</Badge>
                              </TableCell>
                              <TableCell className="text-sm">{entry.action}</TableCell>
                              <TableCell className="text-xs text-muted-foreground">{entry.target}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        Showing page {auditQ.data.page} ({auditQ.data.total} total)
                      </span>
                      <div className="flex gap-2">
                        <Button size="sm" variant="outline" disabled={auditPage <= 1} onClick={() => setAuditPage((p) => p - 1)}>
                          Previous
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={auditPage * auditQ.data.pageSize >= auditQ.data.total}
                          onClick={() => setAuditPage((p) => p + 1)}
                        >
                          Next
                        </Button>
                      </div>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {canDeleteReq && (
          <TabsContent value="danger">
            <Card className="border-red-300">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2 text-red-800">
                  <AlertTriangle className="h-4 w-4" />
                  Request clinic deletion
                </CardTitle>
                <CardDescription>
                  Self-service hard deletion is disabled to protect patient records. Submitting this request opens a high-priority ticket with Kivi Health platform support and requires owner re-authentication.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={onDeleteRequest} className="space-y-4 max-w-lg">
                  {deleteErr && <p className="text-sm text-destructive">{deleteErr}</p>}
                  <div>
                    <Label htmlFor="del-reason">Reason for deletion request *</Label>
                    <Textarea
                      id="del-reason"
                      rows={3}
                      placeholder="Explain why your clinic workspace should be closed..."
                      value={deleteReason}
                      onChange={(e) => setDeleteReason(e.target.value)}
                    />
                  </div>
                  <Button type="submit" variant="destructive" disabled={requestDeletion.isPending}>
                    {requestDeletion.isPending ? "Submitting..." : "Request clinic deletion"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>

      <Dialog open={!!auditDetail} onOpenChange={(v) => !v && setAuditDetail(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Audit entry details</DialogTitle>
            <DialogDescription>{auditDetail?.action}</DialogDescription>
          </DialogHeader>
          {auditDetail && (
            <div className="space-y-3 text-xs">
              <p>
                <strong>Actor:</strong> {auditDetail.actorName} ({auditDetail.actorRole}) | <strong>IP:</strong> {auditDetail.ip}
              </p>
              {Boolean(auditDetail.before) && (
                <div>
                  <p className="font-semibold mb-1">Before</p>
                  <pre className="rounded bg-muted p-2 overflow-x-auto">{JSON.stringify(auditDetail.before, null, 2)}</pre>
                </div>
              )}
              {Boolean(auditDetail.after) && (
                <div>
                  <p className="font-semibold mb-1">After</p>
                  <pre className="rounded bg-muted p-2 overflow-x-auto">{JSON.stringify(auditDetail.after, null, 2)}</pre>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
