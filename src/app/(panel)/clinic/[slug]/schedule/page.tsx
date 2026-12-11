"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { CalendarDays, Clock, Plus, Trash2 } from "lucide-react";
import { RequireClinicPermission } from "@/components/shared/guards";
import { useClinicContext } from "@/components/clinic/shell";
import { useSchedule, useSchedulePreview } from "@/lib/api/clinic";
import { api } from "@/lib/api/client";
import { qk, useApiMutation } from "@/lib/api/session";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

interface DayRangeItem {
  weekday: number;
  start: string;
  end: string;
}

export default function ClinicSchedulePage() {
  return (
    <RequireClinicPermission perm="schedule:manage">
      <ScheduleContent />
    </RequireClinicPermission>
  );
}

function ScheduleContent() {
  const { clinicId } = useClinicContext();
  const schedQ = useSchedule();

  const [providerId, setProviderId] = useState<string>("");
  const [locationId, setLocationId] = useState<string>("");
  const [ranges, setRanges] = useState<DayRangeItem[]>([]);
  const [breaks, setBreaks] = useState<{ weekday: number | "all"; start: string; end: string; label: string }[]>([]);
  const [timeOff, setTimeOff] = useState<{ start: string; end: string; reason: string }[]>([]);

  const [slotInterval, setSlotInterval] = useState(30);
  const [bufferMinutes, setBufferMinutes] = useState(0);

  const [overrideDate, setOverrideDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [overrideClosed, setOverrideClosed] = useState(false);
  const [overrideStart, setOverrideStart] = useState("09:00");
  const [overrideEnd, setOverrideEnd] = useState("13:00");
  const [overrideNote, setOverrideNote] = useState("");
  const [overrideTargetProvider, setOverrideTargetProvider] = useState<string>("");

  const [holidayDate, setHolidayDate] = useState("");
  const [holidayName, setHolidayName] = useState("");

  const [previewDate, setPreviewDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [previewReasonId, setPreviewReasonId] = useState("");

  useEffect(() => {
    if (!schedQ.data) return;
    if (!providerId && schedQ.data.providers.length > 0) {
      setProviderId(schedQ.data.providers[0].id);
    }
    if (!locationId && schedQ.data.locations.length > 0) {
      setLocationId(schedQ.data.locations[0].id);
    }
    if (!previewReasonId && schedQ.data.reasons.length > 0) {
      setPreviewReasonId(schedQ.data.reasons[0].id);
    }
    setSlotInterval(schedQ.data.settings.slotInterval);
    setBufferMinutes(schedQ.data.settings.bufferMinutes);
  }, [schedQ.data, providerId, locationId, previewReasonId]);

  useEffect(() => {
    const prov = schedQ.data?.providers.find((p) => p.id === providerId);
    if (!prov) return;
    const filtered = (prov.hours ?? []).filter((h) =>
      locationId ? h.locationId === locationId || h.locationId === null || h.locationId === undefined : true,
    );
    if (filtered.length > 0) {
      setRanges(filtered.map((h) => ({ weekday: h.weekday, start: h.start, end: h.end })));
    } else if (prov.weeklyHours) {
      const next: DayRangeItem[] = [];
      for (let d = 0; d < 7; d++) {
        const day = prov.weeklyHours[d as 0 | 1 | 2 | 3 | 4 | 5 | 6];
        if (day?.enabled) next.push({ weekday: d, start: day.start, end: day.end });
      }
      setRanges(next);
    } else {
      setRanges([]);
    }
    setBreaks(prov.breaks ?? []);
    setTimeOff(prov.timeOff ?? []);
  }, [providerId, locationId, schedQ.data]);

  const previewQ = useSchedulePreview({
    date: previewDate,
    reasonId: previewReasonId || undefined,
    providerId: providerId || undefined,
    locationId: locationId || undefined,
  });

  const saveProviderSchedule = useApiMutation(
    () =>
      api(`/api/clinics/${clinicId}/schedule/provider`, {
        method: "PUT",
        body: JSON.stringify({
          providerId,
          locationId: locationId || null,
          ranges,
          breaks,
          timeOff,
        }),
      }),
    {
      invalidate: [qk.clinicRes(clinicId, "schedule"), qk.clinicRes(clinicId, "providers"), qk.clinicRes(clinicId, "schedule-preview"), qk.clinicRes(clinicId, "overview")],
      success: "Provider schedule saved",
    },
  );

  const saveRules = useApiMutation(
    () =>
      api(`/api/clinics/${clinicId}/schedule/rules`, {
        method: "PUT",
        body: JSON.stringify({ slotInterval, bufferMinutes }),
      }),
    {
      invalidate: [qk.clinicRes(clinicId, "schedule"), qk.clinicRes(clinicId, "schedule-preview")],
      success: "Slot rules updated",
    },
  );

  const addOverride = useApiMutation(
    () =>
      api(`/api/clinics/${clinicId}/schedule/overrides`, {
        method: "POST",
        body: JSON.stringify({
          date: overrideDate,
          providerId: overrideTargetProvider || null,
          locationId: locationId || null,
          closed: overrideClosed,
          ranges: overrideClosed ? [] : [{ start: overrideStart, end: overrideEnd }],
          note: overrideNote,
        }),
      }),
    {
      invalidate: [qk.clinicRes(clinicId, "schedule"), qk.clinicRes(clinicId, "schedule-preview")],
      success: "Date override saved",
      onSuccess: () => setOverrideNote(""),
    },
  );

  const deleteOverride = useApiMutation(
    (id: string) => api(`/api/clinics/${clinicId}/schedule/overrides?id=${encodeURIComponent(id)}`, { method: "DELETE" }),
    { invalidate: [qk.clinicRes(clinicId, "schedule"), qk.clinicRes(clinicId, "schedule-preview")], success: "Override removed" },
  );

  const addHoliday = useApiMutation(
    () =>
      api(`/api/clinics/${clinicId}/schedule/holidays`, {
        method: "POST",
        body: JSON.stringify({ date: holidayDate, name: holidayName }),
      }),
    {
      invalidate: [qk.clinicRes(clinicId, "schedule"), qk.clinicRes(clinicId, "schedule-preview")],
      success: "Clinic holiday added",
      onSuccess: () => {
        setHolidayDate("");
        setHolidayName("");
      },
    },
  );

  const deleteHoliday = useApiMutation(
    (id: string) => api(`/api/clinics/${clinicId}/schedule/holidays/${id}`, { method: "DELETE" }),
    { invalidate: [qk.clinicRes(clinicId, "schedule"), qk.clinicRes(clinicId, "schedule-preview")], success: "Holiday removed" },
  );

  if (schedQ.isLoading) return <LoadingState label="Loading schedule..." />;
  if (schedQ.isError || !schedQ.data) return <ErrorState error={schedQ.error} onRetry={() => schedQ.refetch()} />;

  const { providers, locations, reasons, holidays, overrides, timeZone } = schedQ.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Schedule"
        description={`Working hours, breaks, date overrides, holidays, and slot preview (${timeZone}).`}
      />

      <Tabs defaultValue="hours">
        <TabsList>
          <TabsTrigger value="hours">Weekly hours & breaks</TabsTrigger>
          <TabsTrigger value="overrides">Overrides & holidays</TabsTrigger>
          <TabsTrigger value="rules">Slot defaults & preview</TabsTrigger>
        </TabsList>

        <TabsContent value="hours" className="space-y-6">
          {providers.length === 0 ? (
            <Card className="border-[#E2E5E1]">
              <CardContent className="p-0">
                <EmptyState
                  icon={Clock}
                  title="Add a provider first"
                  description="Create at least one provider before setting weekly working hours."
                />
              </CardContent>
            </Card>
          ) : (
            <Card className="border-[#E2E5E1]">
              <CardHeader>
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div className="flex flex-wrap gap-3">
                    <div>
                      <Label htmlFor="sc-prov">Provider</Label>
                      <select
                        id="sc-prov"
                        value={providerId}
                        onChange={(e) => setProviderId(e.target.value)}
                        className="mt-1 flex h-9 rounded-md border border-input bg-background px-3 py-1 text-sm"
                      >
                        {providers.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.displayName}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <Label htmlFor="sc-loc">Location</Label>
                      <select
                        id="sc-loc"
                        value={locationId}
                        onChange={(e) => setLocationId(e.target.value)}
                        className="mt-1 flex h-9 rounded-md border border-input bg-background px-3 py-1 text-sm"
                      >
                        <option value="">All locations</option>
                        {locations.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    className="bg-[#0D4F4B] hover:bg-[#0B2E2B]"
                    onClick={() => saveProviderSchedule.mutate()}
                    disabled={saveProviderSchedule.isPending}
                  >
                    {saveProviderSchedule.isPending ? "Saving..." : "Save working hours"}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-3">
                  {WEEKDAYS.map((dayName, idx) => {
                    const dayRanges = ranges
                      .map((r, globalIdx) => ({ ...r, globalIdx }))
                      .filter((r) => r.weekday === idx);
                    return (
                      <div key={dayName} className="rounded-md border border-[#E2E5E1] p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-sm">{dayName}</span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setRanges([...ranges, { weekday: idx, start: "09:00", end: "17:00" }])}
                          >
                            <Plus className="mr-1 h-3.5 w-3.5" />
                            Add shift
                          </Button>
                        </div>
                        {dayRanges.length === 0 ? (
                          <p className="mt-1 text-xs text-muted-foreground">Closed / day off</p>
                        ) : (
                          <div className="mt-2 space-y-2">
                            {dayRanges.map((r) => (
                              <div key={r.globalIdx} className="flex flex-wrap items-center gap-2">
                                <Input
                                  type="time"
                                  className="w-36"
                                  value={r.start}
                                  onChange={(e) => {
                                    const copy = [...ranges];
                                    copy[r.globalIdx] = { ...copy[r.globalIdx], start: e.target.value };
                                    setRanges(copy);
                                  }}
                                />
                                <span className="text-xs text-muted-foreground">to</span>
                                <Input
                                  type="time"
                                  className="w-36"
                                  value={r.end}
                                  onChange={(e) => {
                                    const copy = [...ranges];
                                    copy[r.globalIdx] = { ...copy[r.globalIdx], end: e.target.value };
                                    setRanges(copy);
                                  }}
                                />
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="text-destructive"
                                  onClick={() => setRanges(ranges.filter((_, i) => i !== r.globalIdx))}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-md border p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold">Recurring breaks</h3>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setBreaks([...breaks, { weekday: "all", start: "13:00", end: "14:00", label: "Lunch" }])}
                      >
                        <Plus className="mr-1 h-3.5 w-3.5" />
                        Add break
                      </Button>
                    </div>
                    {breaks.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No recurring breaks.</p>
                    ) : (
                      breaks.map((b, i) => (
                        <div key={i} className="flex flex-wrap items-center gap-2">
                          <Input
                            className="w-28"
                            placeholder="Label"
                            value={b.label}
                            onChange={(e) => {
                              const next = [...breaks];
                              next[i] = { ...next[i], label: e.target.value };
                              setBreaks(next);
                            }}
                          />
                          <Input
                            type="time"
                            className="w-28"
                            value={b.start}
                            onChange={(e) => {
                              const next = [...breaks];
                              next[i] = { ...next[i], start: e.target.value };
                              setBreaks(next);
                            }}
                          />
                          <Input
                            type="time"
                            className="w-28"
                            value={b.end}
                            onChange={(e) => {
                              const next = [...breaks];
                              next[i] = { ...next[i], end: e.target.value };
                              setBreaks(next);
                            }}
                          />
                          <Button type="button" size="sm" variant="ghost" onClick={() => setBreaks(breaks.filter((_, idx) => idx !== i))}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="rounded-md border p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold">Provider time off</h3>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setTimeOff([...timeOff, { start: format(new Date(), "yyyy-MM-dd"), end: format(new Date(), "yyyy-MM-dd"), reason: "Time off" }])
                        }
                      >
                        <Plus className="mr-1 h-3.5 w-3.5" />
                        Add time off
                      </Button>
                    </div>
                    {timeOff.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No scheduled time off.</p>
                    ) : (
                      timeOff.map((t, i) => (
                        <div key={i} className="flex flex-wrap items-center gap-2">
                          <Input
                            type="date"
                            className="w-36"
                            value={t.start}
                            onChange={(e) => {
                              const next = [...timeOff];
                              next[i] = { ...next[i], start: e.target.value };
                              setTimeOff(next);
                            }}
                          />
                          <Input
                            type="date"
                            className="w-36"
                            value={t.end}
                            onChange={(e) => {
                              const next = [...timeOff];
                              next[i] = { ...next[i], end: e.target.value };
                              setTimeOff(next);
                            }}
                          />
                          <Input
                            className="flex-1 min-w-[100px]"
                            placeholder="Reason"
                            value={t.reason}
                            onChange={(e) => {
                              const next = [...timeOff];
                              next[i] = { ...next[i], reason: e.target.value };
                              setTimeOff(next);
                            }}
                          />
                          <Button type="button" size="sm" variant="ghost" onClick={() => setTimeOff(timeOff.filter((_, idx) => idx !== i))}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="overrides" className="grid gap-6 md:grid-cols-2">
          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base">Date overrides</CardTitle>
              <CardDescription>Open extra hours or mark a single day closed for a provider or clinic.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-3 rounded-md border p-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="ov-date">Date</Label>
                    <Input id="ov-date" type="date" value={overrideDate} onChange={(e) => setOverrideDate(e.target.value)} />
                  </div>
                  <div>
                    <Label htmlFor="ov-prov">Scope</Label>
                    <select
                      id="ov-prov"
                      value={overrideTargetProvider}
                      onChange={(e) => setOverrideTargetProvider(e.target.value)}
                      className="flex h-9 w-full rounded-md border border-input bg-background px-2 py-1 text-sm"
                    >
                      <option value="">All providers</option>
                      {providers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.displayName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input type="checkbox" checked={overrideClosed} onChange={(e) => setOverrideClosed(e.target.checked)} />
                  Closed on this date
                </label>
                {!overrideClosed && (
                  <div className="flex items-center gap-2">
                    <Input type="time" value={overrideStart} onChange={(e) => setOverrideStart(e.target.value)} />
                    <span className="text-xs text-muted-foreground">to</span>
                    <Input type="time" value={overrideEnd} onChange={(e) => setOverrideEnd(e.target.value)} />
                  </div>
                )}
                <Input placeholder="Optional note (e.g. Extended Friday)" value={overrideNote} onChange={(e) => setOverrideNote(e.target.value)} />
                <Button size="sm" className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" onClick={() => addOverride.mutate()} disabled={addOverride.isPending}>
                  Add override
                </Button>
              </div>

              {overrides.length === 0 ? (
                <p className="text-sm text-muted-foreground">No date overrides saved.</p>
              ) : (
                <div className="divide-y rounded-md border">
                  {overrides.map((o) => (
                    <div key={o.id} className="flex items-center justify-between gap-2 p-3 text-sm">
                      <div>
                        <p className="font-medium">
                          {o.date}{" "}
                          <Badge variant={o.closed ? "danger" : "info"} className="ml-1">
                            {o.closed ? "Closed" : o.ranges.map((r) => `${r.start}-${r.end}`).join(", ")}
                          </Badge>
                        </p>
                        {o.note && <p className="text-xs text-muted-foreground">{o.note}</p>}
                      </div>
                      <Button size="sm" variant="ghost" onClick={() => deleteOverride.mutate(o.id)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base">Clinic holidays</CardTitle>
              <CardDescription>Public holidays or clinic-wide closure dates.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Input type="date" className="w-40" value={holidayDate} onChange={(e) => setHolidayDate(e.target.value)} />
                <Input className="flex-1 min-w-[140px]" placeholder="Holiday name" value={holidayName} onChange={(e) => setHolidayName(e.target.value)} />
                <Button
                  size="sm"
                  className="bg-[#0D4F4B] hover:bg-[#0B2E2B]"
                  disabled={!holidayDate || !holidayName.trim() || addHoliday.isPending}
                  onClick={() => addHoliday.mutate()}
                >
                  Add
                </Button>
              </div>
              {holidays.length === 0 ? (
                <p className="text-sm text-muted-foreground">No clinic holidays configured.</p>
              ) : (
                <div className="divide-y rounded-md border">
                  {holidays.map((h) => (
                    <div key={h.id} className="flex items-center justify-between p-3 text-sm">
                      <div>
                        <p className="font-medium">{h.name}</p>
                        <p className="text-xs text-muted-foreground">{h.date}</p>
                      </div>
                      <Button size="sm" variant="ghost" onClick={() => deleteHoliday.mutate(h.id)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="rules" className="grid gap-6 md:grid-cols-2">
          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base">Clinic slot defaults</CardTitle>
              <CardDescription>Default step interval and buffer minutes between consecutive bookings.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="sl-int">Slot interval (minutes)</Label>
                <select
                  id="sl-int"
                  value={slotInterval}
                  onChange={(e) => setSlotInterval(Number(e.target.value))}
                  className="mt-1 flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                >
                  {[10, 15, 20, 30, 45, 60].map((v) => (
                    <option key={v} value={v}>
                      Every {v} minutes
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="sl-buf">Buffer between appointments (minutes)</Label>
                <Input
                  id="sl-buf"
                  type="number"
                  min={0}
                  max={60}
                  value={bufferMinutes}
                  onChange={(e) => setBufferMinutes(Number(e.target.value))}
                />
              </div>
              <Button className="bg-[#0D4F4B] hover:bg-[#0B2E2B]" onClick={() => saveRules.mutate()} disabled={saveRules.isPending}>
                {saveRules.isPending ? "Saving..." : "Save defaults"}
              </Button>
            </CardContent>
          </Card>

          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base">Live slot preview</CardTitle>
              <CardDescription>Verify DST-safe slots generated for any date in {timeZone}.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="pv-date">Date</Label>
                  <Input id="pv-date" type="date" value={previewDate} onChange={(e) => setPreviewDate(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="pv-reason">Visit reason</Label>
                  <select
                    id="pv-reason"
                    value={previewReasonId}
                    onChange={(e) => setPreviewReasonId(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-input bg-background px-2 py-1 text-sm"
                  >
                    {reasons.length === 0 && <option value="">No reasons yet</option>}
                    {reasons.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.duration}m)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {previewQ.isLoading ? (
                <LoadingState label="Generating slots..." />
              ) : !previewQ.data || previewQ.data.slots.length === 0 ? (
                <EmptyState
                  icon={CalendarDays}
                  title="No slots available on this date"
                  description="Check provider weekly hours, date overrides, holidays, or active locations."
                />
              ) : (
                <div className="flex flex-wrap gap-2">
                  {previewQ.data.slots.map((s) => (
                    <Badge key={`${s.providerId}-${s.start}`} variant="outline" className="py-1 px-2.5 text-xs">
                      {s.start.slice(11, 16)}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
