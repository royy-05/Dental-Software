"use client";

import { useState } from "react";
import { Archive, BookOpen, Download, Pencil, Plus, RotateCcw, Upload } from "lucide-react";
import { api } from "@/lib/api/client";
import { qk, useApiMutation } from "@/lib/api/session";
import {
  useAdminLibraryCarriers,
  useAdminLibraryReasons,
  useAdminLibraryTemplates,
  type AdminLibraryCarrier,
  type AdminLibraryReason,
  type AdminLibraryTemplate,
} from "@/lib/api/admin";
import { RequirePlatformPermission } from "@/components/admin/shell";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

export default function AdminLibrariesPage() {
  return (
    <RequirePlatformPermission perm="libraries:write">
      <LibrariesContent />
    </RequirePlatformPermission>
  );
}

function LibrariesContent() {
  const [tab, setTab] = useState<"reasons" | "carriers" | "templates">("reasons");
  const [category, setCategory] = useState("all");
  const [showArchived, setShowArchived] = useState(true);

  const reasonsQ = useAdminLibraryReasons({ category, includeArchived: String(showArchived) });
  const carriersQ = useAdminLibraryCarriers({ category, includeArchived: String(showArchived) });
  const templatesQ = useAdminLibraryTemplates({ category, includeArchived: String(showArchived) });

  const [reasonDlg, setReasonDlg] = useState<{ open: boolean; item?: AdminLibraryReason }>({ open: false });
  const [reasonForm, setReasonForm] = useState({ name: "", description: "", category: "general", duration: 30, patientType: "both", specialty: "dental" });

  const [carrierDlg, setCarrierDlg] = useState<{ open: boolean; item?: AdminLibraryCarrier }>({ open: false });
  const [carrierForm, setCarrierForm] = useState({ name: "", category: "general" });

  const [tplDlg, setTplDlg] = useState<{ open: boolean; item?: AdminLibraryTemplate }>({ open: false });
  const [tplForm, setTplForm] = useState({ name: "", event: "", category: "general", subject: "", body: "" });

  const [csvDlg, setCsvDlg] = useState(false);
  const [csvRaw, setCsvRaw] = useState("");

  const saveReason = useApiMutation(
    () =>
      reasonDlg.item
        ? api(`/api/admin/libraries/reasons/${reasonDlg.item.id}`, { method: "PATCH", body: { ...reasonForm, duration: Number(reasonForm.duration) } })
        : api("/api/admin/libraries/reasons", { method: "POST", body: { mode: "single", ...reasonForm, duration: Number(reasonForm.duration) } }),
    { invalidate: [qk.admin("lib-reasons")], success: "Visit reason saved", onSuccess: () => setReasonDlg({ open: false }) },
  );

  const toggleReasonArchive = useApiMutation(
    ({ id, archived }: { id: string; archived: boolean }) => api(`/api/admin/libraries/reasons/${id}`, { method: "PATCH", body: { archived } }),
    { invalidate: [qk.admin("lib-reasons")], success: "Library updated" },
  );

  const saveCarrier = useApiMutation(
    () =>
      carrierDlg.item
        ? api(`/api/admin/libraries/carriers/${carrierDlg.item.id}`, { method: "PATCH", body: carrierForm })
        : api("/api/admin/libraries/carriers", { method: "POST", body: { mode: "single", ...carrierForm } }),
    { invalidate: [qk.admin("lib-carriers")], success: "Insurance carrier saved", onSuccess: () => setCarrierDlg({ open: false }) },
  );

  const toggleCarrierArchive = useApiMutation(
    ({ id, archived }: { id: string; archived: boolean }) => api(`/api/admin/libraries/carriers/${id}`, { method: "PATCH", body: { archived } }),
    { invalidate: [qk.admin("lib-carriers")], success: "Library updated" },
  );

  const saveTpl = useApiMutation(
    () =>
      tplDlg.item
        ? api(`/api/admin/libraries/templates/${tplDlg.item.id}`, { method: "PATCH", body: { name: tplForm.name, category: tplForm.category, subject: tplForm.subject, body: tplForm.body } })
        : api("/api/admin/libraries/templates", { method: "POST", body: { mode: "single", ...tplForm } }),
    { invalidate: [qk.admin("lib-templates"), qk.admin("messaging")], success: "Template saved", onSuccess: () => setTplDlg({ open: false }) },
  );

  const toggleTplArchive = useApiMutation(
    ({ id, archived }: { id: string; archived: boolean }) => api(`/api/admin/libraries/templates/${id}`, { method: "PATCH", body: { archived } }),
    { invalidate: [qk.admin("lib-templates"), qk.admin("messaging")], success: "Template library updated" },
  );

  const importCsvMut = useApiMutation(
    () => api<{ imported: number }>(`/api/admin/libraries/${tab}`, { method: "POST", body: { mode: "import", csv: csvRaw } }),
    {
      invalidate: [qk.admin("lib-reasons"), qk.admin("lib-carriers"), qk.admin("lib-templates")],
      success: (res) => `Imported ${res.imported} item(s)`,
      onSuccess: () => {
        setCsvDlg(false);
        setCsvRaw("");
      },
    },
  );

  if (reasonsQ.isLoading || carriersQ.isLoading || templatesQ.isLoading) return <LoadingState label="Loading global libraries..." />;
  if (reasonsQ.isError || carriersQ.isError || templatesQ.isError) return <ErrorState />;

  const reasons = reasonsQ.data?.items ?? [];
  const carriers = carriersQ.data?.items ?? [];
  const templates = templatesQ.data?.items ?? [];

  const allCategories = Array.from(
    new Set([
      ...reasons.map((r) => r.category),
      ...carriers.map((c) => c.category),
      ...templates.map((t) => t.category),
    ]),
  ).sort();

  const openCreate = () => {
    if (tab === "reasons") {
      setReasonForm({ name: "", description: "", category: "general", duration: 30, patientType: "both", specialty: "dental" });
      setReasonDlg({ open: true });
    } else if (tab === "carriers") {
      setCarrierForm({ name: "", category: "general" });
      setCarrierDlg({ open: true });
    } else {
      setTplForm({ name: "", event: "", category: "general", subject: "", body: "" });
      setTplDlg({ open: true });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Global libraries"
        description="Curated master lists of visit reasons, insurance carriers and email templates that clinics copy into their workspaces."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <a href={`/api/admin/libraries/${tab}?format=csv`}>
                <Download className="mr-1.5 h-4 w-4" aria-hidden /> Export CSV
              </a>
            </Button>
            <Button variant="outline" size="sm" onClick={() => setCsvDlg(true)}>
              <Upload className="mr-1.5 h-4 w-4" aria-hidden /> Import CSV
            </Button>
            <Button size="sm" onClick={openCreate}>
              <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Add {tab === "reasons" ? "reason" : tab === "carriers" ? "insurance" : "template"}
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-white p-3">
        <select aria-label="Category filter" value={category} onChange={(e) => setCategory(e.target.value)} className="h-9 rounded-md border bg-background px-3 text-sm">
          <option value="all">All categories</option>
          {allCategories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <Button variant={showArchived ? "secondary" : "outline"} size="sm" onClick={() => setShowArchived((s) => !s)}>
          {showArchived ? "Showing archived" : "Hiding archived"}
        </Button>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as "reasons" | "carriers" | "templates")}>
        <TabsList>
          <TabsTrigger value="reasons">Visit reasons ({reasons.length})</TabsTrigger>
          <TabsTrigger value="carriers">Insurances ({carriers.length})</TabsTrigger>
          <TabsTrigger value="templates">Message templates ({templates.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="reasons" className="mt-4">
          <Card>
            <CardContent className="p-0">
              {reasons.length === 0 ? (
                <EmptyState icon={BookOpen} title="No visit reasons in library" description="Add reusable dental, physio or dermatology visit reasons or import via CSV." />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Specialty</TableHead>
                      <TableHead>Duration</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {reasons.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell>
                          <div className="font-medium">{r.name}</div>
                          <div className="text-xs text-muted-foreground">{r.description}</div>
                        </TableCell>
                        <TableCell><Badge variant="outline">{r.category}</Badge></TableCell>
                        <TableCell className="text-sm capitalize">{r.specialty}</TableCell>
                        <TableCell className="font-mono text-xs">{r.duration} min ({r.patientType})</TableCell>
                        <TableCell><Badge variant={r.archived ? "muted" : "success"}>{r.archived ? "Archived" : "Active"}</Badge></TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setReasonForm({ name: r.name, description: r.description, category: r.category, duration: r.duration, patientType: r.patientType, specialty: r.specialty });
                                setReasonDlg({ open: true, item: r });
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden />
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => toggleReasonArchive.mutate({ id: r.id, archived: !r.archived })}>
                              {r.archived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="carriers" className="mt-4">
          <Card>
            <CardContent className="p-0">
              {carriers.length === 0 ? (
                <EmptyState icon={BookOpen} title="No insurance carriers in library" description="Create master insurance carriers for clinics to select during setup." />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Carrier name</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {carriers.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="font-medium">{c.name}</TableCell>
                        <TableCell><Badge variant="outline">{c.category}</Badge></TableCell>
                        <TableCell><Badge variant={c.archived ? "muted" : "success"}>{c.archived ? "Archived" : "Active"}</Badge></TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setCarrierForm({ name: c.name, category: c.category });
                                setCarrierDlg({ open: true, item: c });
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden />
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => toggleCarrierArchive.mutate({ id: c.id, archived: !c.archived })}>
                              {c.archived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="templates" className="mt-4">
          <Card>
            <CardContent className="p-0">
              {templates.length === 0 ? (
                <EmptyState icon={BookOpen} title="No message templates in library" />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Template</TableHead>
                      <TableHead>Event key</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {templates.map((t) => (
                      <TableRow key={t.id}>
                        <TableCell>
                          <div className="font-medium">{t.name || t.event}</div>
                          <div className="text-xs text-muted-foreground">{t.subject}</div>
                        </TableCell>
                        <TableCell className="font-mono text-xs">{t.event}</TableCell>
                        <TableCell><Badge variant="outline">{t.category}</Badge></TableCell>
                        <TableCell><Badge variant={t.archived ? "muted" : "success"}>{t.archived ? "Archived" : "Active"}</Badge></TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setTplForm({ name: t.name, event: t.event, category: t.category, subject: t.subject, body: t.body });
                                setTplDlg({ open: true, item: t });
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden />
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => toggleTplArchive.mutate({ id: t.id, archived: !t.archived })}>
                              {t.archived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                            </Button>
                          </div>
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

      {/* Reason Dialog */}
      <Dialog open={reasonDlg.open} onOpenChange={(o) => setReasonDlg({ open: o })}>
        <DialogContent>
          <DialogHeader><DialogTitle>{reasonDlg.item ? "Edit visit reason" : "Add library visit reason"}</DialogTitle></DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); saveReason.mutate(); }} className="space-y-3">
            <div className="space-y-1"><Label>Name</Label><Input required value={reasonForm.name} onChange={(e) => setReasonForm((f) => ({ ...f, name: e.target.value }))} /></div>
            <div className="space-y-1"><Label>Description</Label><Input value={reasonForm.description} onChange={(e) => setReasonForm((f) => ({ ...f, description: e.target.value }))} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Category</Label><Input required value={reasonForm.category} onChange={(e) => setReasonForm((f) => ({ ...f, category: e.target.value }))} /></div>
              <div className="space-y-1"><Label>Duration (min)</Label><Input type="number" min={5} max={480} value={reasonForm.duration} onChange={(e) => setReasonForm((f) => ({ ...f, duration: Number(e.target.value) }))} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Specialty</Label>
                <Input value={reasonForm.specialty} onChange={(e) => setReasonForm((f) => ({ ...f, specialty: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label>Patient type</Label>
                <select value={reasonForm.patientType} onChange={(e) => setReasonForm((f) => ({ ...f, patientType: e.target.value }))} className="h-9 w-full rounded-md border bg-background px-3 text-sm">
                  <option value="both">Both</option>
                  <option value="new">New only</option>
                  <option value="existing">Existing only</option>
                </select>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setReasonDlg({ open: false })}>Cancel</Button>
              <Button type="submit" disabled={saveReason.isPending}>Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Carrier Dialog */}
      <Dialog open={carrierDlg.open} onOpenChange={(o) => setCarrierDlg({ open: o })}>
        <DialogContent>
          <DialogHeader><DialogTitle>{carrierDlg.item ? "Edit carrier" : "Add insurance carrier"}</DialogTitle></DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); saveCarrier.mutate(); }} className="space-y-3">
            <div className="space-y-1"><Label>Carrier name</Label><Input required value={carrierForm.name} onChange={(e) => setCarrierForm((f) => ({ ...f, name: e.target.value }))} /></div>
            <div className="space-y-1"><Label>Category</Label><Input required value={carrierForm.category} onChange={(e) => setCarrierForm((f) => ({ ...f, category: e.target.value }))} /></div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCarrierDlg({ open: false })}>Cancel</Button>
              <Button type="submit" disabled={saveCarrier.isPending}>Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Template Dialog */}
      <Dialog open={tplDlg.open} onOpenChange={(o) => setTplDlg({ open: o })}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>{tplDlg.item ? "Edit library template" : "Add email template"}</DialogTitle></DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); saveTpl.mutate(); }} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Display name</Label><Input required value={tplForm.name} onChange={(e) => setTplForm((f) => ({ ...f, name: e.target.value }))} /></div>
              <div className="space-y-1"><Label>Event key</Label><Input required disabled={Boolean(tplDlg.item)} value={tplForm.event} onChange={(e) => setTplForm((f) => ({ ...f, event: e.target.value }))} /></div>
            </div>
            <div className="space-y-1"><Label>Category</Label><Input required value={tplForm.category} onChange={(e) => setTplForm((f) => ({ ...f, category: e.target.value }))} /></div>
            <div className="space-y-1"><Label>Subject</Label><Input value={tplForm.subject} onChange={(e) => setTplForm((f) => ({ ...f, subject: e.target.value }))} /></div>
            <div className="space-y-1"><Label>Body</Label><Textarea rows={6} required value={tplForm.body} onChange={(e) => setTplForm((f) => ({ ...f, body: e.target.value }))} /></div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTplDlg({ open: false })}>Cancel</Button>
              <Button type="submit" disabled={saveTpl.isPending}>Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* CSV Import Dialog */}
      <Dialog open={csvDlg} onOpenChange={setCsvDlg}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Import {tab} CSV</DialogTitle>
            <DialogDescription>Upload or paste CSV content matching the Export CSV column headers.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              type="file"
              accept=".csv,text/csv"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) setCsvRaw(await file.text());
              }}
            />
            <Textarea rows={7} className="font-mono text-xs" value={csvRaw} onChange={(e) => setCsvRaw(e.target.value)} placeholder="Paste CSV rows here..." />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCsvDlg(false)}>Cancel</Button>
            <Button onClick={() => importCsvMut.mutate()} disabled={!csvRaw.trim() || importCsvMut.isPending}>Import</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
