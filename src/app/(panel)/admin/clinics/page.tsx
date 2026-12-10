"use client";

import { useState } from "react";
import Link from "next/link";
import { Building2, Plus, Upload } from "lucide-react";
import { api } from "@/lib/api/client";
import { qk, useApiMutation, usePlatformCan } from "@/lib/api/session";
import { useAdminClinics, useAdminGroups, useAdminPlans } from "@/lib/api/admin";
import { parseCsv } from "@/lib/csv";
import { RequirePlatformPermission, ReadOnlyBanner } from "@/components/admin/shell";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";

interface CsvPreviewResult {
  mode: "preview" | "commit";
  total?: number;
  validCount?: number;
  created?: number;
  errorCount: number;
  rows: {
    rowNumber: number;
    valid: boolean;
    errors: string[];
    normalized: { name: string; slug: string; country: string; planId: string; ownerEmail: string };
  }[];
}

function slugifyName(v: string) {
  return v
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export default function AdminClinicsPage() {
  return (
    <RequirePlatformPermission perm="clinics:read">
      <ClinicsContent />
    </RequirePlatformPermission>
  );
}

function ClinicsContent() {
  const canWrite = usePlatformCan()("clinics:write");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [planFilter, setPlanFilter] = useState("all");
  const [groupFilter, setGroupFilter] = useState("all");
  const [page, setPage] = useState(1);

  const clinicsQ = useAdminClinics({ q: search || undefined, status, planId: planFilter, groupId: groupFilter, page });
  const plansQ = useAdminPlans();
  const groupsQ = useAdminGroups();

  const [registerOpen, setRegisterOpen] = useState(false);
  const [slugEdited, setSlugEdited] = useState(false);
  const [form, setForm] = useState({
    name: "",
    slug: "",
    specialty: "dental" as "dental" | "physio" | "dermatology",
    country: "AE",
    timeZone: "Asia/Dubai",
    currency: "AED",
    phone: "",
    address: "",
    planId: "starter",
    groupId: "",
    ownerName: "",
    ownerEmail: "",
  });

  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState("name,slug,specialty,country,timeZone,currency,phone,address,planId,groupId,ownerName,ownerEmail\n");
  const [preview, setPreview] = useState<CsvPreviewResult | null>(null);

  const registerMut = useApiMutation(() => api("/api/admin/clinics", { body: { ...form, groupId: form.groupId || null } }), {
    invalidate: [qk.admin("clinics"), qk.admin("overview"), qk.admin("audit")],
    success: "Clinic registered and owner invitation queued",
    onSuccess: () => {
      setRegisterOpen(false);
      setSlugEdited(false);
      setForm({
        name: "",
        slug: "",
        specialty: "dental",
        country: "AE",
        timeZone: "Asia/Dubai",
        currency: "AED",
        phone: "",
        address: "",
        planId: "starter",
        groupId: "",
        ownerName: "",
        ownerEmail: "",
      });
    },
  });

  const parseCsvRows = () => {
    const parsed = parseCsv(csvText);
    return parsed.rows.map((r) => ({
      name: r.name ?? "",
      slug: r.slug ?? "",
      specialty: r.specialty ?? "dental",
      country: r.country ?? "",
      timeZone: r.timezone || r.time_zone || "Asia/Dubai",
      currency: r.currency || "USD",
      phone: r.phone ?? "",
      address: r.address ?? "",
      planId: r.planid || r.plan || "starter",
      groupId: r.groupid || r.group || undefined,
      ownerName: r.ownername || r.owner_name || "",
      ownerEmail: r.owneremail || r.owner_email || "",
    }));
  };

  const previewMut = useApiMutation(
    () => api<CsvPreviewResult>("/api/admin/clinics/import", { body: { mode: "preview", rows: parseCsvRows() } }),
    { errorToast: true, onSuccess: (res) => setPreview(res) },
  );

  const commitMut = useApiMutation(
    () => api<CsvPreviewResult>("/api/admin/clinics/import", { body: { mode: "commit", rows: parseCsvRows() } }),
    {
      invalidate: [qk.admin("clinics"), qk.admin("overview"), qk.admin("audit")],
      success: (res) => `Imported ${res.created ?? 0} clinic(s) and queued owner invites`,
      onSuccess: () => {
        setImportOpen(false);
        setPreview(null);
      },
    },
  );

  if (clinicsQ.isLoading) return <LoadingState label="Loading clinics..." />;
  if (clinicsQ.isError || !clinicsQ.data) return <ErrorState onRetry={() => clinicsQ.refetch()} />;

  const { items, total, limit } = clinicsQ.data;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const plans = plansQ.data ?? [];
  const groups = groupsQ.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clinics"
        description="Searchable clinic directory, onboarding provisioning, groups, and CSV import."
        actions={
          canWrite ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                <Upload className="mr-1.5 h-4 w-4" aria-hidden /> Import CSV
              </Button>
              <Button size="sm" onClick={() => setRegisterOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Register clinic
              </Button>
            </div>
          ) : undefined
        }
      />

      <ReadOnlyBanner perm="clinics:write" />

      <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-white p-3">
        <Input
          placeholder="Search name, slug, country or email..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="w-full sm:w-64"
        />
        <select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-md border bg-background px-3 text-sm"
        >
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="trial">Trial</option>
          <option value="paused">Paused</option>
          <option value="suspended">Suspended</option>
        </select>
        <select
          aria-label="Filter by plan"
          value={planFilter}
          onChange={(e) => {
            setPlanFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-md border bg-background px-3 text-sm"
        >
          <option value="all">All plans</option>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by group"
          value={groupFilter}
          onChange={(e) => {
            setGroupFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-md border bg-background px-3 text-sm"
        >
          <option value="all">All groups</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </div>

      <Card>
        <CardContent className="p-0">
          {items.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No clinics found"
              description={total === 0 ? "Register your first clinic to send a clinic owner invite and configure their workspace." : "Try clearing one of your search filters."}
              action={
                canWrite && total === 0 ? (
                  <Button size="sm" onClick={() => setRegisterOpen(true)}>
                    <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Register clinic
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Clinic</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Group</TableHead>
                  <TableHead>Owner</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <div className="font-medium">{c.name}</div>
                      <div className="font-mono text-xs text-muted-foreground">/{c.slug}</div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <Badge
                          variant={
                            c.deletedAt
                              ? "danger"
                              : c.status === "active"
                                ? "success"
                                : c.status === "suspended"
                                  ? "danger"
                                  : "info"
                          }
                        >
                          {c.deletedAt ? "deleted" : c.status}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell>{c.planName}</TableCell>
                    <TableCell>{c.groupName ?? "Independent"}</TableCell>
                    <TableCell>
                      {c.owner ? (
                        <div>
                          <div className="text-sm">{c.owner.email}</div>
                        </div>
                      ) : c.pendingInvite ? (
                        <div>
                          <div className="text-sm">{c.pendingInvite.email}</div>
                          <Badge variant="warning" className="mt-0.5 text-[10px]">
                            Invite pending
                          </Badge>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">Unassigned</span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{c.createdAt.slice(0, 10)}</TableCell>
                    <TableCell className="text-right">
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/admin/clinics/${c.id}`}>Manage</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {total > limit && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            Page {page} of {totalPages} ({total} clinics)
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        </div>
      )}

      {/* Register clinic dialog */}
      <Dialog open={registerOpen} onOpenChange={setRegisterOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Register new clinic</DialogTitle>
            <DialogDescription>
              Creates the clinic workspace and emails the owner a single-use 7-day setup invitation.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              registerMut.mutate();
            }}
            className="grid gap-4 sm:grid-cols-2"
          >
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="reg-name">Clinic name</Label>
              <Input
                id="reg-name"
                required
                value={form.name}
                onChange={(e) => {
                  const name = e.target.value;
                  setForm((f) => ({ ...f, name, slug: slugEdited ? f.slug : slugifyName(name) }));
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reg-slug">Booking slug</Label>
              <Input
                id="reg-slug"
                required
                value={form.slug}
                onChange={(e) => {
                  setSlugEdited(true);
                  setForm((f) => ({ ...f, slug: slugifyName(e.target.value) }));
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reg-spec">Specialty</Label>
              <select
                id="reg-spec"
                value={form.specialty}
                onChange={(e) => setForm((f) => ({ ...f, specialty: e.target.value as "dental" | "physio" | "dermatology" }))}
                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="dental">Dental</option>
                <option value="physio">Physiotherapy</option>
                <option value="dermatology">Dermatology</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reg-country">Country</Label>
              <Input id="reg-country" required value={form.country} onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))} placeholder="AE or IN" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reg-currency">Currency</Label>
              <Input id="reg-currency" required value={form.currency} onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value.toUpperCase() }))} placeholder="AED, INR or USD" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reg-tz">Time zone</Label>
              <Input id="reg-tz" required value={form.timeZone} onChange={(e) => setForm((f) => ({ ...f, timeZone: e.target.value }))} placeholder="Asia/Dubai or Asia/Kolkata" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reg-phone">Phone</Label>
              <Input id="reg-phone" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="reg-addr">Address</Label>
              <Input id="reg-addr" value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reg-plan">Plan</Label>
              <select
                id="reg-plan"
                value={form.planId}
                onChange={(e) => setForm((f) => ({ ...f, planId: e.target.value }))}
                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reg-group">Clinic group (optional)</Label>
              <select
                id="reg-group"
                value={form.groupId}
                onChange={(e) => setForm((f) => ({ ...f, groupId: e.target.value }))}
                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="">Independent clinic</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reg-oname">Owner name</Label>
              <Input id="reg-oname" required value={form.ownerName} onChange={(e) => setForm((f) => ({ ...f, ownerName: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reg-oemail">Owner email</Label>
              <Input id="reg-oemail" type="email" required value={form.ownerEmail} onChange={(e) => setForm((f) => ({ ...f, ownerEmail: e.target.value }))} />
            </div>
            <DialogFooter className="sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setRegisterOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={registerMut.isPending}>
                {registerMut.isPending ? "Creating..." : "Create clinic & email invite"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* CSV Import with preview dialog */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Import clinics from CSV</DialogTitle>
            <DialogDescription>
              Validate rows first. Owner invitations are NOT sent until you review errors and confirm import.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="csv-file">Upload CSV file (optional)</Label>
              <Input
                id="csv-file"
                type="file"
                accept=".csv,text/csv"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setCsvText(await file.text());
                    setPreview(null);
                  }
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="csv-raw">CSV content</Label>
              <Textarea
                id="csv-raw"
                rows={6}
                className="font-mono text-xs"
                value={csvText}
                onChange={(e) => {
                  setCsvText(e.target.value);
                  setPreview(null);
                }}
              />
            </div>

            {preview && (
              <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold">
                    Validation preview: {preview.validCount ?? 0} valid, {preview.errorCount} with errors
                  </span>
                </div>
                <div className="max-h-48 overflow-y-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Row</TableHead>
                        <TableHead>Clinic</TableHead>
                        <TableHead>Slug</TableHead>
                        <TableHead>Owner</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {preview.rows.map((r) => (
                        <TableRow key={r.rowNumber}>
                          <TableCell>{r.rowNumber}</TableCell>
                          <TableCell>{r.normalized.name || "(blank)"}</TableCell>
                          <TableCell className="font-mono text-xs">{r.normalized.slug || "(blank)"}</TableCell>
                          <TableCell className="text-xs">{r.normalized.ownerEmail}</TableCell>
                          <TableCell>
                            {r.valid ? (
                              <Badge variant="success">Ready</Badge>
                            ) : (
                              <span className="text-xs text-destructive">{r.errors.join("; ")}</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => previewMut.mutate()} disabled={previewMut.isPending}>
              {previewMut.isPending ? "Checking..." : "Validate & preview"}
            </Button>
            <Button
              onClick={() => commitMut.mutate()}
              disabled={!preview || (preview.validCount ?? 0) === 0 || commitMut.isPending}
            >
              {commitMut.isPending ? "Importing..." : `Confirm import (${preview?.validCount ?? 0}) & send invites`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
