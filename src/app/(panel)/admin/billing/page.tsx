"use client";

import { useState } from "react";
import { CreditCard, Download, Plus } from "lucide-react";
import { api } from "@/lib/api/client";
import { qk, useApiMutation, usePlatformCan } from "@/lib/api/session";
import { useAdminClinics, useAdminInvoices, useAdminPlans } from "@/lib/api/admin";
import type { Plan } from "@/types";
import { RequirePlatformPermission, ReadOnlyBanner } from "@/components/admin/shell";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function AdminBillingPage() {
  return (
    <RequirePlatformPermission perm="billing:read">
      <BillingContent />
    </RequirePlatformPermission>
  );
}

function BillingContent() {
  const canWrite = usePlatformCan()("billing:write");
  const [invStatus, setInvStatus] = useState("all");
  const [invPage, setInvPage] = useState(1);

  const plansQ = useAdminPlans();
  const invoicesQ = useAdminInvoices({ status: invStatus, page: invPage });
  const clinicsQ = useAdminClinics({ includeDeleted: "false" });

  const [planOpen, setPlanOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<Plan | null>(null);
  const [planForm, setPlanForm] = useState({
    name: "",
    priceMonthly: 0,
    currency: "USD",
    billingPeriod: "monthly",
    description: "",
    locations: 1,
    providers: 5,
    users: 5,
    bookingsPerMonth: 500,
    active: true,
  });

  const [invOpen, setInvOpen] = useState(false);
  const [invForm, setInvForm] = useState({ clinicId: "", amount: 0, currency: "USD", dueInDays: 14, status: "open", notes: "" });

  const [assignOpen, setAssignOpen] = useState(false);
  const [assignClinicId, setAssignClinicId] = useState("");
  const [assignPlanId, setAssignPlanId] = useState("starter");

  const savePlanMut = useApiMutation(
    () => {
      const payload = {
        name: planForm.name,
        priceMonthly: Number(planForm.priceMonthly),
        currency: planForm.currency.toUpperCase(),
        billingPeriod: planForm.billingPeriod,
        description: planForm.description,
        active: planForm.active,
        limits: {
          locations: Number(planForm.locations),
          providers: Number(planForm.providers),
          users: Number(planForm.users),
          bookingsPerMonth: Number(planForm.bookingsPerMonth),
          modules: editingPlan?.limits.modules ?? ["performance"],
        },
      };
      return editingPlan
        ? api(`/api/admin/plans/${editingPlan.id}`, { method: "PATCH", body: payload })
        : api("/api/admin/plans", { method: "POST", body: payload });
    },
    { invalidate: [qk.admin("plans"), qk.admin("audit")], success: "Plan saved", onSuccess: () => setPlanOpen(false) },
  );

  const createInvMut = useApiMutation(
    () =>
      api("/api/admin/invoices", {
        method: "POST",
        body: { ...invForm, amount: Number(invForm.amount), dueInDays: Number(invForm.dueInDays) },
      }),
    { invalidate: [qk.admin("invoices"), qk.admin("audit")], success: "Billing record created", onSuccess: () => setInvOpen(false) },
  );

  const updateInvStatus = useApiMutation(
    ({ id, status }: { id: string; status: "paid" | "void" | "overdue" | "open" }) =>
      api(`/api/admin/invoices/${id}`, { method: "PATCH", body: { status } }),
    { invalidate: [qk.admin("invoices"), qk.admin("audit")], success: "Billing record updated" },
  );

  const assignPlanMut = useApiMutation(
    () => api(`/api/admin/clinics/${assignClinicId}`, { method: "PATCH", body: { planId: assignPlanId } }),
    { invalidate: [qk.admin("clinics"), qk.admin("audit")], success: "Assigned plan to clinic", onSuccess: () => setAssignOpen(false) },
  );

  if (plansQ.isLoading || invoicesQ.isLoading) return <LoadingState label="Loading plans and billing..." />;
  if (plansQ.isError || invoicesQ.isError) return <ErrorState onRetry={() => { plansQ.refetch(); invoicesQ.refetch(); }} />;

  const plans = plansQ.data ?? [];
  const invData = invoicesQ.data;
  const clinics = clinicsQ.data?.items ?? [];

  const openNewPlan = () => {
    setEditingPlan(null);
    setPlanForm({ name: "", priceMonthly: 0, currency: "USD", billingPeriod: "monthly", description: "", locations: 1, providers: 5, users: 5, bookingsPerMonth: 500, active: true });
    setPlanOpen(true);
  };

  const openEditPlan = (p: Plan) => {
    setEditingPlan(p);
    setPlanForm({
      name: p.name,
      priceMonthly: p.priceMonthly,
      currency: p.currency ?? "USD",
      billingPeriod: p.billingPeriod ?? "monthly",
      description: p.description ?? "",
      locations: p.limits.locations,
      providers: p.limits.providers,
      users: p.limits.users ?? 5,
      bookingsPerMonth: p.limits.bookingsPerMonth ?? 500,
      active: p.active ?? true,
    });
    setPlanOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Plans & Billing"
        description="Manage subscription tiers, assign plans to clinics and track manual invoices before payment gateway integration."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <a href={`/api/admin/invoices?format=csv&status=${invStatus}`}>
                <Download className="mr-1.5 h-4 w-4" aria-hidden /> Export CSV
              </a>
            </Button>
            {canWrite && clinics.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setAssignClinicId(clinics[0]!.id);
                  setAssignOpen(true);
                }}
              >
                Assign plan to clinic
              </Button>
            )}
          </div>
        }
      />

      <ReadOnlyBanner perm="billing:write" />

      <Tabs defaultValue="plans">
        <TabsList>
          <TabsTrigger value="plans">Plans ({plans.length})</TabsTrigger>
          <TabsTrigger value="records">Manual billing records ({invData?.total ?? 0})</TabsTrigger>
        </TabsList>

        <TabsContent value="plans" className="mt-4 space-y-4">
          {canWrite && (
            <div className="flex justify-end">
              <Button size="sm" onClick={openNewPlan}>
                <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Create plan
              </Button>
            </div>
          )}
          <div className="grid gap-4 md:grid-cols-3">
            {plans.map((p) => (
              <Card key={p.id}>
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-lg">{p.name}</CardTitle>
                    <Badge variant={p.active === false ? "muted" : "success"}>{p.active === false ? "Inactive" : "Active"}</Badge>
                  </div>
                  <CardDescription>{p.description || "Custom tier"}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 text-sm">
                  <p className="font-mono text-2xl font-bold">
                    {p.currency ?? "USD"} {p.priceMonthly}
                    <span className="text-xs font-normal text-muted-foreground"> / {p.billingPeriod ?? "monthly"}</span>
                  </p>
                  <dl className="space-y-1 text-xs text-muted-foreground">
                    <div className="flex justify-between">
                      <dt>Locations</dt>
                      <dd className="font-medium text-foreground">{p.limits.locations}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Providers</dt>
                      <dd className="font-medium text-foreground">{p.limits.providers}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Staff users</dt>
                      <dd className="font-medium text-foreground">{p.limits.users ?? "-"}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Bookings / month</dt>
                      <dd className="font-medium text-foreground">{p.limits.bookingsPerMonth ?? "-"}</dd>
                    </div>
                  </dl>
                  {canWrite && (
                    <Button variant="outline" size="sm" className="w-full" onClick={() => openEditPlan(p)}>
                      Edit plan
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="records" className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              aria-label="Filter invoices by status"
              value={invStatus}
              onChange={(e) => {
                setInvStatus(e.target.value);
                setInvPage(1);
              }}
              className="h-9 rounded-md border bg-white px-3 text-sm"
            >
              <option value="all">All records</option>
              <option value="open">Open</option>
              <option value="overdue">Overdue</option>
              <option value="paid">Paid</option>
              <option value="void">Void</option>
            </select>
            {canWrite && clinics.length > 0 && (
              <Button
                size="sm"
                onClick={() => {
                  setInvForm({ clinicId: clinics[0]!.id, amount: 0, currency: "USD", dueInDays: 14, status: "open", notes: "" });
                  setInvOpen(true);
                }}
              >
                <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Record manual invoice
              </Button>
            )}
          </div>

          <Card>
            <CardContent className="p-0">
              {!invData || invData.items.length === 0 ? (
                <EmptyState
                  icon={CreditCard}
                  title="No manual billing records yet"
                  description="Invoices recorded for clinics appear here. Filter by overdue or export CSV for accounting."
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Invoice #</TableHead>
                      <TableHead>Clinic</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Due date</TableHead>
                      <TableHead>Paid date</TableHead>
                      <TableHead>Notes</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {invData.items.map((inv) => (
                      <TableRow key={inv.id}>
                        <TableCell className="font-mono text-xs">{inv.number}</TableCell>
                        <TableCell>{inv.clinicName}</TableCell>
                        <TableCell className="font-mono">
                          {inv.currency ?? "USD"} {inv.amount}
                        </TableCell>
                        <TableCell>
                          <Badge variant={inv.status === "paid" ? "success" : inv.isOverdue ? "danger" : inv.status === "void" ? "muted" : "info"}>
                            {inv.isOverdue && inv.status === "open" ? "overdue" : inv.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">{inv.dueAt.slice(0, 10)}</TableCell>
                        <TableCell className="text-xs">{inv.paidAt ? inv.paidAt.slice(0, 10) : "-"}</TableCell>
                        <TableCell className="max-w-[160px] truncate text-xs text-muted-foreground">{inv.notes || "-"}</TableCell>
                        <TableCell className="text-right">
                          {canWrite && inv.status !== "paid" && inv.status !== "void" && (
                            <Button size="sm" variant="outline" onClick={() => updateInvStatus.mutate({ id: inv.id, status: "paid" })}>
                              Mark paid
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
      </Tabs>

      {/* Create/Edit Plan Dialog */}
      <Dialog open={planOpen} onOpenChange={setPlanOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingPlan ? `Edit ${editingPlan.name}` : "Create plan"}</DialogTitle>
            <DialogDescription>Configure pricing, billing period and clinic quotas (requires re-authentication).</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              savePlanMut.mutate();
            }}
            className="grid gap-3 sm:grid-cols-2"
          >
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="pl-name">Plan name</Label>
              <Input id="pl-name" required value={planForm.name} onChange={(e) => setPlanForm((f) => ({ ...f, name: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pl-price">Amount</Label>
              <Input id="pl-price" type="number" min={0} value={planForm.priceMonthly} onChange={(e) => setPlanForm((f) => ({ ...f, priceMonthly: Number(e.target.value) }))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pl-cur">Currency</Label>
              <Input id="pl-cur" value={planForm.currency} onChange={(e) => setPlanForm((f) => ({ ...f, currency: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pl-period">Billing period</Label>
              <select
                id="pl-period"
                value={planForm.billingPeriod}
                onChange={(e) => setPlanForm((f) => ({ ...f, billingPeriod: e.target.value }))}
                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="annual">Annual</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="pl-loc">Locations limit</Label>
              <Input id="pl-loc" type="number" min={1} value={planForm.locations} onChange={(e) => setPlanForm((f) => ({ ...f, locations: Number(e.target.value) }))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pl-prov">Providers limit</Label>
              <Input id="pl-prov" type="number" min={1} value={planForm.providers} onChange={(e) => setPlanForm((f) => ({ ...f, providers: Number(e.target.value) }))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pl-users">Users limit</Label>
              <Input id="pl-users" type="number" min={1} value={planForm.users} onChange={(e) => setPlanForm((f) => ({ ...f, users: Number(e.target.value) }))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pl-book">Bookings / month</Label>
              <Input id="pl-book" type="number" min={0} value={planForm.bookingsPerMonth} onChange={(e) => setPlanForm((f) => ({ ...f, bookingsPerMonth: Number(e.target.value) }))} />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="pl-desc">Description</Label>
              <Input id="pl-desc" value={planForm.description} onChange={(e) => setPlanForm((f) => ({ ...f, description: e.target.value }))} />
            </div>
            <DialogFooter className="sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setPlanOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={savePlanMut.isPending}>{savePlanMut.isPending ? "Saving..." : "Save plan"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Manual Invoice Dialog */}
      <Dialog open={invOpen} onOpenChange={setInvOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Record manual invoice</DialogTitle>
            <DialogDescription>Track offline billing for a clinic.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createInvMut.mutate();
            }}
            className="space-y-3"
          >
            <div className="space-y-1">
              <Label htmlFor="inv-clinic">Clinic</Label>
              <select
                id="inv-clinic"
                value={invForm.clinicId}
                onChange={(e) => setInvForm((f) => ({ ...f, clinicId: e.target.value }))}
                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
              >
                {clinics.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="inv-amount">Amount</Label>
                <Input id="inv-amount" type="number" min={0} required value={invForm.amount} onChange={(e) => setInvForm((f) => ({ ...f, amount: Number(e.target.value) }))} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="inv-currency">Currency</Label>
                <Input id="inv-currency" value={invForm.currency} onChange={(e) => setInvForm((f) => ({ ...f, currency: e.target.value.toUpperCase() }))} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="inv-due">Due in (days)</Label>
                <Input id="inv-due" type="number" min={0} value={invForm.dueInDays} onChange={(e) => setInvForm((f) => ({ ...f, dueInDays: Number(e.target.value) }))} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="inv-status">Initial status</Label>
                <select
                  id="inv-status"
                  value={invForm.status}
                  onChange={(e) => setInvForm((f) => ({ ...f, status: e.target.value }))}
                  className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                >
                  <option value="open">Open</option>
                  <option value="paid">Paid</option>
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="inv-notes">Notes</Label>
              <Input id="inv-notes" value={invForm.notes} onChange={(e) => setInvForm((f) => ({ ...f, notes: e.target.value }))} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setInvOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createInvMut.isPending}>{createInvMut.isPending ? "Saving..." : "Create record"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Assign Plan Dialog */}
      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Assign plan to clinic</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="ap-clinic">Clinic</Label>
              <select id="ap-clinic" value={assignClinicId} onChange={(e) => setAssignClinicId(e.target.value)} className="h-9 w-full rounded-md border bg-background px-3 text-sm">
                {clinics.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ap-plan">Plan</Label>
              <select id="ap-plan" value={assignPlanId} onChange={(e) => setAssignPlanId(e.target.value)} className="h-9 w-full rounded-md border bg-background px-3 text-sm">
                {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignOpen(false)}>Cancel</Button>
            <Button onClick={() => assignPlanMut.mutate()} disabled={assignPlanMut.isPending}>Assign plan</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
