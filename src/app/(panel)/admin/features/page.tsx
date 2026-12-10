"use client";

import { useState } from "react";
import { Flag, Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/api/client";
import { qk, useApiMutation } from "@/lib/api/session";
import { useAdminFlags } from "@/lib/api/admin";
import { RequirePlatformPermission } from "@/components/admin/shell";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";

export default function AdminFeaturesPage() {
  return (
    <RequirePlatformPermission perm="flags:write">
      <FeaturesContent />
    </RequirePlatformPermission>
  );
}

function FeaturesContent() {
  const q = useAdminFlags();
  const [overrideClinic, setOverrideClinic] = useState<Record<string, string>>({});

  const toggleFlag = useApiMutation(
    (payload: { scope: "platform"; key: string; enabled: boolean } | { scope: "clinic"; clinicId: string; key: string; enabled: boolean | null }) =>
      api("/api/admin/flags", { method: "PATCH", body: payload }),
    { invalidate: [qk.admin("flags"), qk.admin("audit")], success: "Feature flag updated" },
  );

  if (q.isLoading) return <LoadingState label="Loading feature flags..." />;
  if (q.isError || !q.data) return <ErrorState onRetry={() => q.refetch()} />;

  const { flags, clinics } = q.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Feature flags"
        description="Control platform-wide defaults and per-clinic overrides with change attribution."
      />

      {flags.length === 0 ? (
        <EmptyState icon={Flag} title="No feature flags defined" />
      ) : (
        <div className="space-y-4">
          {flags.map((f) => (
            <Card key={f.key}>
              <CardHeader className="flex flex-row items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-base">{f.label}</CardTitle>
                    <Badge variant="outline" className="font-mono text-[11px]">
                      {f.key}
                    </Badge>
                    <Badge variant={f.stage === "active" ? "success" : "muted"}>
                      {f.stage === "active" ? "Active capability" : "Later phase"}
                    </Badge>
                  </div>
                  <CardDescription className="mt-1">{f.description}</CardDescription>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Last updated by {f.updatedByName}
                    {f.updatedAt ? ` at ${new Date(f.updatedAt).toLocaleString()}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-muted-foreground">Platform default</span>
                  <Switch
                    checked={f.enabled}
                    onCheckedChange={(checked) => toggleFlag.mutate({ scope: "platform", key: f.key, enabled: checked })}
                    aria-label={`Toggle platform default for ${f.label}`}
                  />
                </div>
              </CardHeader>

              <CardContent className="border-t bg-muted/20 pt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Per-clinic overrides</p>
                {f.overrides.length > 0 ? (
                  <div className="mt-2 space-y-2">
                    {f.overrides.map((ov) => (
                      <div key={ov.clinicId} className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-white px-3 py-2 text-sm">
                        <div>
                          <span className="font-medium">{ov.clinicName}</span>
                          <span className="ml-2 text-xs text-muted-foreground">
                            by {ov.updatedByName} ({new Date(ov.updatedAt).toLocaleDateString()})
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <Switch
                            checked={ov.enabled}
                            onCheckedChange={(checked) => toggleFlag.mutate({ scope: "clinic", clinicId: ov.clinicId, key: f.key, enabled: checked })}
                          />
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-destructive"
                            onClick={() => toggleFlag.mutate({ scope: "clinic", clinicId: ov.clinicId, key: f.key, enabled: null })}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-muted-foreground">All clinics inherit the platform default.</p>
                )}

                {clinics.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Select clinic override for ${f.label}`}
                      value={overrideClinic[f.key] ?? ""}
                      onChange={(e) => setOverrideClinic((s) => ({ ...s, [f.key]: e.target.value }))}
                      className="h-8 rounded-md border bg-white px-2.5 text-xs"
                    >
                      <option value="">Add clinic override...</option>
                      {clinics.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!overrideClinic[f.key]}
                      onClick={() => {
                        const cid = overrideClinic[f.key];
                        if (cid) {
                          toggleFlag.mutate({ scope: "clinic", clinicId: cid, key: f.key, enabled: !f.enabled });
                          setOverrideClinic((s) => ({ ...s, [f.key]: "" }));
                        }
                      }}
                    >
                      <Plus className="mr-1 h-3.5 w-3.5" aria-hidden /> Override
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
