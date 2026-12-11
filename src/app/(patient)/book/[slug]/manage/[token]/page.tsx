"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { addDays, format } from "date-fns";
import { AlertCircle, CalendarDays, CheckCircle2, Clock, MapPin, Phone, Stethoscope, XCircle } from "lucide-react";
import { publicApi, useManageView } from "@/lib/api/public";
import { ApiClientError, errorMessage } from "@/lib/api/client";
import { fromWall, toWall } from "@/lib/time";
import { t, type PatientLocale } from "@/i18n/patient";
import { safeBrandColor } from "@/components/widget/contrast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";

export default function ManageBookingPage() {
  const params = useParams<{ slug: string; token: string }>();
  const locale: PatientLocale = "en";
  const viewQ = useManageView(params.token);

  const [mode, setMode] = useState<"view" | "reschedule" | "cancel">("view");
  const [providerId, setProviderId] = useState("any");
  const [availability, setAvailability] = useState<Record<string, number>>({});
  const [selectedDay, setSelectedDay] = useState("");
  const [daySlots, setDaySlots] = useState<{ start: string; providerId: string }[]>([]);
  const [chosenSlot, setChosenSlot] = useState<{ start: string; providerId: string } | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);

  useEffect(() => {
    if (viewQ.data?.appointment.providerId) {
      setProviderId(viewQ.data.appointment.providerId);
    }
  }, [viewQ.data?.appointment.providerId]);

  useEffect(() => {
    if (mode !== "reschedule" || !params.token) return;
    let active = true;
    const fromKey = format(new Date(), "yyyy-MM-dd");
    publicApi
      .manageAvailability(params.token, { from: fromKey, days: 42, providerId })
      .then((map) => {
        if (!active) return;
        setAvailability(map);
        const firstOpen = Object.entries(map)
          .filter(([, cnt]) => cnt > 0)
          .sort(([a], [b]) => a.localeCompare(b))[0]?.[0];
        setSelectedDay((cur) => (cur && (map[cur] ?? 0) > 0 ? cur : firstOpen ?? fromKey));
      })
      .catch(() => {
        if (active) setAvailability({});
      });
    return () => {
      active = false;
    };
  }, [mode, params.token, providerId]);

  useEffect(() => {
    if (mode !== "reschedule" || !params.token || !selectedDay) return;
    let active = true;
    publicApi
      .manageSlots(params.token, { date: selectedDay, providerId })
      .then((slots) => {
        if (!active) return;
        setDaySlots(slots.map((s) => ({ start: toWall(s.start), providerId: s.providerId })));
      })
      .catch(() => {
        if (active) setDaySlots([]);
      });
    return () => {
      active = false;
    };
  }, [mode, params.token, selectedDay, providerId]);

  const calendarDays = useMemo(() => {
    const base = new Date();
    return Array.from({ length: 28 }, (_, i) => format(addDays(base, i), "yyyy-MM-dd"));
  }, []);

  if (viewQ.isLoading) {
    return (
      <div lang={locale} className="min-h-screen bg-[#F7F6F2] flex items-center justify-center p-6 text-sm text-muted-foreground">
        {t(locale, "common.loading")}
      </div>
    );
  }

  if (viewQ.isError || !viewQ.data) {
    const details = viewQ.error instanceof ApiClientError ? (viewQ.error.details as { clinicContact?: { name?: string; phone?: string; email?: string } }) : undefined;
    const contact = details?.clinicContact;
    return (
      <div lang={locale} className="min-h-screen bg-[#F7F6F2] px-4 py-16">
        <div className="mx-auto max-w-md">
          <Card className="border-[#E2E5E1]">
            <CardHeader className="text-center">
              <AlertCircle className="mx-auto mb-2 h-8 w-8 text-amber-600" aria-hidden />
              <CardTitle>{t(locale, "manage.invalidTitle")}</CardTitle>
              <CardDescription>{t(locale, "manage.invalidBody")}</CardDescription>
            </CardHeader>
            {contact && (
              <CardContent className="space-y-1.5 text-center text-sm text-muted-foreground">
                <p className="font-medium text-foreground">{t(locale, "manage.contactClinic", { clinic: contact.name ?? "the clinic" })}</p>
                {contact.phone && <p>{contact.phone}</p>}
                {contact.email && <p>{contact.email}</p>}
              </CardContent>
            )}
          </Card>
        </div>
      </div>
    );
  }

  const { clinic, appointment, reason, provider, location, providers, canModify, cutoffMessage } = viewQ.data;
  const brand = safeBrandColor(clinic.primaryColor);

  async function confirmReschedule() {
    if (!chosenSlot || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      await publicApi.reschedule(params.token, { start: chosenSlot.start, providerId: chosenSlot.providerId });
      setDoneMessage(t(locale, "manage.rescheduledDone"));
      setMode("view");
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirmCancel() {
    if (busy) return;
    setBusy(true);
    setActionError(null);
    try {
      await publicApi.cancel(params.token, { note: cancelReason.trim() || undefined });
      setDoneMessage(t(locale, "manage.cancelledDone"));
      setMode("view");
      await viewQ.refetch();
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div lang={locale} className="min-h-screen bg-[#F7F6F2] px-4 py-10 text-[#1A2B2A]">
      <div className="mx-auto max-w-xl space-y-6">
        <Card className="border-[#E2E5E1]">
          <CardHeader className="border-b">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{clinic.name}</p>
                <CardTitle className="mt-1 text-xl">{t(locale, "manage.title")}</CardTitle>
              </div>
              <Badge variant={appointment.status === "confirmed" ? "success" : appointment.status === "cancelled" ? "danger" : "warning"}>
                {appointment.status}
              </Badge>
            </div>
            <CardDescription>{t(locale, "manage.subtitle")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5 p-6">
            {doneMessage && (
              <div className="flex items-start gap-2.5 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <p>{doneMessage}</p>
              </div>
            )}

            {actionError && (
              <div role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                {actionError}
              </div>
            )}

            <div className="space-y-2 rounded-lg border p-4 text-sm">
              <p className="font-semibold">{appointment.patientName}</p>
              <p className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4" style={{ color: brand }} aria-hidden />
                <span>
                  {format(fromWall(appointment.start), "EEE, MMM d, yyyy 'at' h:mm a")} ({clinic.timeZone})
                </span>
              </p>
              {reason && (
                <p className="flex items-center gap-2 text-muted-foreground">
                  <Clock className="h-4 w-4" aria-hidden />
                  <span>
                    {reason.name} ({t(locale, "common.minutes", { minutes: reason.duration })})
                  </span>
                </p>
              )}
              {provider && (
                <p className="flex items-center gap-2 text-muted-foreground">
                  <Stethoscope className="h-4 w-4" aria-hidden />
                  <span>{provider.displayName}</span>
                </p>
              )}
              {location && (
                <p className="flex items-center gap-2 text-muted-foreground">
                  <MapPin className="h-4 w-4" aria-hidden />
                  <span>
                    {location.name} ({[location.address, location.city].filter(Boolean).join(", ")})
                  </span>
                </p>
              )}
            </div>

            {!doneMessage && !canModify && cutoffMessage && (
              <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 space-y-1">
                <p>{cutoffMessage}</p>
                {clinic.phone && (
                  <p className="flex items-center gap-1.5 font-medium pt-1">
                    <Phone className="h-3.5 w-3.5" aria-hidden />
                    <a href={`tel:${clinic.phone}`} className="underline">
                      {clinic.phone}
                    </a>
                  </p>
                )}
              </div>
            )}

            {!doneMessage && canModify && mode === "view" && (
              <div className="flex flex-wrap gap-3">
                <Button className="text-white" style={{ backgroundColor: brand }} onClick={() => setMode("reschedule")}>
                  {t(locale, "manage.rescheduleButton")}
                </Button>
                <Button variant="destructive" onClick={() => setMode("cancel")}>
                  <XCircle className="mr-2 h-4 w-4" aria-hidden />
                  {t(locale, "manage.cancelButton")}
                </Button>
              </div>
            )}

            {mode === "reschedule" && (
              <div className="space-y-4 border-t pt-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold">{t(locale, "manage.rescheduleButton")}</h2>
                  <Button variant="ghost" size="sm" onClick={() => setMode("view")}>
                    {t(locale, "common.back")}
                  </Button>
                </div>

                {providers.length > 1 && (
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">{t(locale, "flow.providerTitle")}</label>
                    <select
                      value={providerId}
                      onChange={(e) => {
                        setProviderId(e.target.value);
                        setChosenSlot(null);
                      }}
                      className="mt-1 flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                    >
                      <option value="any">{t(locale, "flow.anyAvailable")}</option>
                      {providers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.displayName}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-7 gap-1.5">
                  {calendarDays.map((day) => {
                    const cnt = availability[day] ?? 0;
                    const active = selectedDay === day;
                    const d = fromWall(`${day}T00:00`);
                    return (
                      <button
                        key={day}
                        type="button"
                        disabled={cnt === 0}
                        onClick={() => {
                          setSelectedDay(day);
                          setChosenSlot(null);
                        }}
                        className={`flex flex-col items-center rounded-md border py-1.5 text-xs ${
                          active
                            ? "border-transparent text-white"
                            : cnt > 0
                              ? "border-[#E2E5E1] bg-white"
                              : "border-transparent bg-muted/40 text-muted-foreground/50"
                        }`}
                        style={active ? { backgroundColor: brand } : undefined}
                      >
                        <span className="text-[10px] uppercase">{format(d, "EEE")}</span>
                        <span className="font-semibold">{format(d, "d")}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {daySlots.map((s) => {
                    const selected = chosenSlot?.start === s.start && chosenSlot?.providerId === s.providerId;
                    return (
                      <Button
                        key={`${s.providerId}-${s.start}`}
                        type="button"
                        variant={selected ? "default" : "outline"}
                        size="sm"
                        style={selected ? { backgroundColor: brand } : undefined}
                        onClick={() => setChosenSlot({ start: s.start, providerId: s.providerId })}
                      >
                        {format(fromWall(s.start), "h:mm a")}
                      </Button>
                    );
                  })}
                </div>

                <Button
                  className="w-full text-white"
                  style={{ backgroundColor: brand }}
                  disabled={!chosenSlot || busy}
                  onClick={confirmReschedule}
                >
                  {busy ? t(locale, "flow.submitting") : t(locale, "flow.confirmReschedule")}
                </Button>
              </div>
            )}

            {mode === "cancel" && (
              <div className="space-y-4 border-t pt-4">
                <h2 className="text-base font-semibold">{t(locale, "manage.cancelConfirmTitle")}</h2>
                <Textarea
                  rows={2}
                  placeholder={t(locale, "manage.cancelReasonPlaceholder")}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => setMode("view")}>
                    {t(locale, "common.back")}
                  </Button>
                  <Button variant="destructive" disabled={busy} onClick={confirmCancel}>
                    {busy ? t(locale, "flow.submitting") : t(locale, "manage.cancelConfirmSubmit")}
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
