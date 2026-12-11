"use client";

import { useState } from "react";
import { Plus, Trash2, Wallet } from "lucide-react";
import { RequireClinicPermission } from "@/components/shared/guards";
import { useClinicContext } from "@/components/clinic/shell";
import { useInsurances } from "@/lib/api/clinic";
import { api } from "@/lib/api/client";
import { qk, useApiMutation } from "@/lib/api/session";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { NETWORK_LABELS, type NetworkStatus } from "@/types";

export default function ClinicInsurancesPage() {
  return (
    <RequireClinicPermission perm="insurances:manage">
      <InsurancesContent />
    </RequireClinicPermission>
  );
}

function InsurancesContent() {
  const { clinicId } = useClinicContext();
  const insQ = useInsurances();
  const [selectedCarrierIds, setSelectedCarrierIds] = useState<string[]>([]);
  const [customName, setCustomName] = useState("");

  const toggleSelfPay = useApiMutation(
    (selfPayAccepted: boolean) =>
      api(`/api/clinics/${clinicId}/insurances`, { method: "PATCH", body: JSON.stringify({ selfPayAccepted }) }),
    { invalidate: [qk.clinicRes(clinicId, "insurances")], success: "Self-pay setting updated" },
  );

  const addCarriers = useApiMutation(
    (payload: { carrierIds?: string[]; customNames?: string[] }) =>
      api(`/api/clinics/${clinicId}/insurances`, { method: "POST", body: JSON.stringify(payload) }),
    {
      invalidate: [qk.clinicRes(clinicId, "insurances")],
      success: "Insurance carriers updated",
      onSuccess: () => {
        setSelectedCarrierIds([]);
        setCustomName("");
      },
    },
  );

  const setStatus = useApiMutation(
    (vars: { id: string; status: NetworkStatus }) =>
      api(`/api/clinics/${clinicId}/insurances/${vars.id}`, { method: "PATCH", body: JSON.stringify({ status: vars.status }) }),
    { invalidate: [qk.clinicRes(clinicId, "insurances")], success: "Network status updated" },
  );

  const removeCarrier = useApiMutation(
    (id: string) => api(`/api/clinics/${clinicId}/insurances/${id}`, { method: "DELETE" }),
    { invalidate: [qk.clinicRes(clinicId, "insurances")], success: "Carrier removed" },
  );

  if (insQ.isLoading) return <LoadingState label="Loading insurance carriers..." />;
  if (insQ.isError || !insQ.data) return <ErrorState error={insQ.error} onRetry={() => insQ.refetch()} />;

  const { selfPayAccepted, insurances, carriers } = insQ.data;
  const existingCarrierIds = new Set(insurances.map((i) => i.carrierId).filter(Boolean));
  const availableLibrary = carriers.filter((c) => !existingCarrierIds.has(c.id));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Insurances"
        description="Manage accepted insurance carriers from the platform directory or add custom clinic carriers."
      />

      <Card className="border-[#E2E5E1]">
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base">Self-pay patients</CardTitle>
            <CardDescription>Allow patients without listed coverage to book as self-pay.</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="self-pay-switch" className="text-sm">
              {selfPayAccepted ? "Enabled" : "Disabled"}
            </Label>
            <Switch
              id="self-pay-switch"
              checked={selfPayAccepted}
              disabled={toggleSelfPay.isPending}
              onCheckedChange={(v) => toggleSelfPay.mutate(v)}
            />
          </div>
        </CardHeader>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2 border-[#E2E5E1]">
          <CardHeader>
            <CardTitle className="text-base">Accepted carriers ({insurances.length})</CardTitle>
            <CardDescription>Set network status or remove carriers from this clinic.</CardDescription>
          </CardHeader>
          <CardContent>
            {insurances.length === 0 ? (
              <EmptyState
                icon={Wallet}
                title="No insurance carriers configured"
                description="Add carriers from the platform directory or enter a custom carrier name."
              />
            ) : (
              <div className="divide-y rounded-md border">
                {insurances.map((item) => (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{item.name}</span>
                      {item.custom && <Badge variant="secondary">Custom</Badge>}
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={item.status}
                        onChange={(e) => setStatus.mutate({ id: item.id, status: e.target.value as NetworkStatus })}
                        className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                        aria-label={`Network status for ${item.name}`}
                      >
                        {(Object.keys(NETWORK_LABELS) as NetworkStatus[]).map((k) => (
                          <option key={k} value={k}>
                            {NETWORK_LABELS[k]}
                          </option>
                        ))}
                      </select>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive"
                        onClick={() => removeCarrier.mutate(item.id)}
                        disabled={removeCarrier.isPending}
                        aria-label={`Remove ${item.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base">Add custom carrier</CardTitle>
              <CardDescription>Add an insurer that is not in the global directory.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex gap-2">
                <Input
                  placeholder="Carrier name..."
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                />
                <Button
                  size="sm"
                  className="bg-[#0D4F4B] hover:bg-[#0B2E2B]"
                  disabled={!customName.trim() || addCarriers.isPending}
                  onClick={() => addCarriers.mutate({ customNames: [customName.trim()] })}
                >
                  <Plus className="mr-1 h-4 w-4" />
                  Add
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base">Platform directory</CardTitle>
              <CardDescription>Select standard carriers to add to your clinic.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {availableLibrary.length === 0 ? (
                <p className="text-sm text-muted-foreground">No additional directory carriers available.</p>
              ) : (
                <>
                  <div className="max-h-60 space-y-2 overflow-y-auto rounded-md border p-3">
                    {availableLibrary.map((c) => (
                      <label key={c.id} className="flex items-center gap-2 text-sm cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedCarrierIds.includes(c.id)}
                          onChange={(e) =>
                            setSelectedCarrierIds((prev) =>
                              e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id),
                            )
                          }
                        />
                        <span>{c.name}</span>
                      </label>
                    ))}
                  </div>
                  <Button
                    size="sm"
                    className="w-full bg-[#0D4F4B] hover:bg-[#0B2E2B]"
                    disabled={selectedCarrierIds.length === 0 || addCarriers.isPending}
                    onClick={() => addCarriers.mutate({ carrierIds: selectedCarrierIds })}
                  >
                    Add selected ({selectedCarrierIds.length})
                  </Button>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
