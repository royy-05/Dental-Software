"use client";

import { useState } from "react";
import { Download, Lock, ScrollText } from "lucide-react";
import type { AuditEntry } from "@/types";
import { useAdminAudit } from "@/lib/api/admin";
import { RequirePlatformPermission } from "@/components/admin/shell";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export default function AdminAuditPage() {
  return (
    <RequirePlatformPermission perm="audit:read">
      <AuditContent />
    </RequirePlatformPermission>
  );
}

function AuditContent() {
  const [filters, setFilters] = useState({
    user: "",
    action: "",
    target: "",
    category: "all",
    ip: "",
    from: "",
    to: "",
    q: "",
    page: 1,
  });
  const [selected, setSelected] = useState<AuditEntry | null>(null);

  const q = useAdminAudit({
    user: filters.user || undefined,
    action: filters.action || undefined,
    target: filters.target || undefined,
    category: filters.category === "all" ? undefined : filters.category,
    ip: filters.ip || undefined,
    from: filters.from || undefined,
    to: filters.to || undefined,
    q: filters.q || undefined,
    page: filters.page,
  });

  if (q.isLoading) return <LoadingState label="Loading audit trail..." />;
  if (q.isError || !q.data) return <ErrorState onRetry={() => q.refetch()} />;

  const { items, total, limit, page } = q.data;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  const csvParams = new URLSearchParams(
    Object.entries({ ...filters, format: "csv" })
      .filter(([, v]) => v !== "" && v !== "all")
      .map(([k, v]) => [k, String(v)]),
  ).toString();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit log"
        description="Tamper-resistant append-only record of sign-ins, privileged changes and access events."
        actions={
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="gap-1 py-1">
              <Lock className="h-3 w-3" aria-hidden /> Append-only DB trigger
            </Badge>
            <Button asChild variant="outline" size="sm">
              <a href={`/api/admin/audit?${csvParams}`}>
                <Download className="mr-1.5 h-4 w-4" aria-hidden /> Export CSV
              </a>
            </Button>
          </div>
        }
      />

      <div className="grid gap-3 rounded-lg border bg-white p-3 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          placeholder="Free text search..."
          value={filters.q}
          onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value, page: 1 }))}
        />
        <Input
          placeholder="Filter by actor..."
          value={filters.user}
          onChange={(e) => setFilters((f) => ({ ...f, user: e.target.value, page: 1 }))}
        />
        <Input
          placeholder="Filter by action or target..."
          value={filters.target}
          onChange={(e) => setFilters((f) => ({ ...f, target: e.target.value, page: 1 }))}
        />
        <Input
          placeholder="Filter by IP..."
          value={filters.ip}
          onChange={(e) => setFilters((f) => ({ ...f, ip: e.target.value, page: 1 }))}
        />
        <select
          aria-label="Filter category"
          value={filters.category}
          onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value, page: 1 }))}
          className="h-9 rounded-md border bg-background px-3 text-sm"
        >
          <option value="all">All categories</option>
          <option value="login">Login</option>
          <option value="security">Security</option>
          <option value="user">User</option>
          <option value="clinic">Clinic</option>
          <option value="billing">Billing</option>
          <option value="support">Support</option>
          <option value="library">Library</option>
          <option value="settings">Settings</option>
          <option value="impersonation">Impersonation</option>
        </select>
        <Input
          type="date"
          aria-label="From date"
          value={filters.from}
          onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value, page: 1 }))}
        />
        <Input
          type="date"
          aria-label="To date"
          value={filters.to}
          onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value, page: 1 }))}
        />
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setFilters({ user: "", action: "", target: "", category: "all", ip: "", from: "", to: "", q: "", page: 1 })}
        >
          Clear filters
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {items.length === 0 ? (
            <EmptyState icon={ScrollText} title="No matching audit entries" description="Adjust your filters to inspect historical events." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Time</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Target</TableHead>
                  <TableHead>IP</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((a) => (
                  <TableRow key={a.id} className="cursor-pointer hover:bg-muted/40" onClick={() => setSelected(a)}>
                    <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">{new Date(a.at).toLocaleString()}</TableCell>
                    <TableCell>
                      <div className="text-sm font-medium">{a.actorName}</div>
                      <div className="text-[11px] text-muted-foreground">{a.actorRole}</div>
                    </TableCell>
                    <TableCell><Badge variant="outline">{a.category}</Badge></TableCell>
                    <TableCell className="font-medium text-sm">{a.action}</TableCell>
                    <TableCell className="max-w-xs truncate text-xs text-muted-foreground">{a.target}</TableCell>
                    <TableCell className="font-mono text-xs">{a.ip}</TableCell>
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
            Page {page} of {totalPages} ({total} events)
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}>
              Previous
            </Button>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}>
              Next
            </Button>
          </div>
        </div>
      )}

      <Sheet open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Audit event details</SheetTitle>
            <SheetDescription>{selected?.action}</SheetDescription>
          </SheetHeader>
          {selected && (
            <div className="mt-6 space-y-4 text-sm">
              <dl className="divide-y rounded-lg border">
                <div className="flex justify-between px-3 py-2"><dt className="text-muted-foreground">Timestamp</dt><dd className="font-mono text-xs">{selected.at}</dd></div>
                <div className="flex justify-between px-3 py-2"><dt className="text-muted-foreground">Actor</dt><dd>{selected.actorName} ({selected.actorRole})</dd></div>
                <div className="flex justify-between px-3 py-2"><dt className="text-muted-foreground">Category</dt><dd>{selected.category}</dd></div>
                <div className="flex justify-between px-3 py-2"><dt className="text-muted-foreground">Target</dt><dd>{selected.target}</dd></div>
                <div className="flex justify-between px-3 py-2"><dt className="text-muted-foreground">IP address</dt><dd className="font-mono text-xs">{selected.ip}</dd></div>
                {selected.userAgent && <div className="px-3 py-2"><dt className="text-muted-foreground">User agent</dt><dd className="mt-1 break-all font-mono text-xs">{selected.userAgent}</dd></div>}
                {selected.details && <div className="px-3 py-2"><dt className="text-muted-foreground">Details</dt><dd className="mt-1">{selected.details}</dd></div>}
              </dl>

              {selected.before !== undefined && (
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Before</p>
                  <pre className="overflow-x-auto rounded-md border bg-muted/40 p-3 font-mono text-xs">
                    {JSON.stringify(selected.before, null, 2)}
                  </pre>
                </div>
              )}
              {selected.after !== undefined && (
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">After</p>
                  <pre className="overflow-x-auto rounded-md border bg-muted/40 p-3 font-mono text-xs">
                    {JSON.stringify(selected.after, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
