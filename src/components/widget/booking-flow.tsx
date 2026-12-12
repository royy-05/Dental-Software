"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { addDays, format } from "date-fns";
import {
  CalendarCheck2,
  CalendarDays,
  Check,
  ChevronLeft,
  Clock,
  Download,
  MapPin,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserCheck,
  X,
} from "lucide-react";
import type { PublicBookingSummary, PublicBundle } from "@/lib/api/public";
import { publicApi } from "@/lib/api/public";
import { errorMessage } from "@/lib/api/client";
import { generateAppointmentIcs } from "@/lib/ics";
import { fromWall, toWall } from "@/lib/time";
import { zonedWallToUtc } from "@/lib/tz";
import { trackBookingEvent } from "@/lib/tracking";
import { t, type PatientLocale } from "@/i18n/patient";
import { safeBrandColor } from "./contrast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type StepKey = "location" | "reason" | "patient_type" | "provider" | "slot" | "details" | "verify" | "review" | "success";

export interface BookingFlowProps {
  bundle: PublicBundle;
  channel: "booking_page" | "widget";
  locale?: PatientLocale;
  preselect?: {
    locationId?: string;
    reasonId?: string;
    providerId?: string;
  };
  tracking?: {
    referrerDomain?: string;
    utm?: { source?: string; medium?: string; campaign?: string };
  };
  onBooked?: () => void;
  onClose?: () => void;
}

function makeSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/-/g, "");
  }
  return `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function BookingFlow({
  bundle,
  channel,
  locale = "en",
  preselect,
  tracking,
  onBooked,
  onClose,
}: BookingFlowProps) {
  const { clinic, locations, reasons, providers, insurances } = bundle;
  const brand = safeBrandColor(clinic.primaryColor);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const sessionIdRef = useRef<string>(makeSessionId());

  const [locationId, setLocationId] = useState<string>(() => {
    if (preselect?.locationId && locations.some((l) => l.id === preselect.locationId)) return preselect.locationId;
    return locations[0]?.id ?? "";
  });
  const [reasonId, setReasonId] = useState<string>(() => {
    if (preselect?.reasonId && reasons.some((r) => r.id === preselect.reasonId)) return preselect.reasonId;
    return "";
  });
  const [patientType, setPatientType] = useState<"new" | "existing">(() =>
    clinic.allowNewPatients ? "new" : "existing",
  );
  const [providerId, setProviderId] = useState<string>(() => {
    if (preselect?.providerId && providers.some((p) => p.id === preselect.providerId)) return preselect.providerId;
    return "any";
  });

  const [selectedDay, setSelectedDay] = useState<string>("");
  const [availability, setAvailability] = useState<Record<string, number>>({});
  const [loadingAvail, setLoadingAvail] = useState(false);
  const [daySlots, setDaySlots] = useState<{ start: string; providerId: string }[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);

  const [selectedSlot, setSelectedSlot] = useState<{ start: string; providerId: string } | null>(null);
  const [holdId, setHoldId] = useState<string>("");
  const [holdExpiresAt, setHoldExpiresAt] = useState<number>(0);
  const [holdRemainingSec, setHoldRemainingSec] = useState<number>(0);
  const [holdWarning, setHoldWarning] = useState<string | null>(null);

  // Patient form fields
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [dob, setDob] = useState("");
  const [gender, setGender] = useState("");
  const [carrierName, setCarrierName] = useState(() => (clinic.selfPayAccepted ? "Self-pay" : insurances[0]?.name ?? ""));
  const [memberId, setMemberId] = useState("");
  const [notes, setNotes] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  // Verification step
  const [verifiedEmail, setVerifiedEmail] = useState<string>("");
  const [verifyCode, setVerifyCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  // Booking submit & summary
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => makeSessionId());
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [bookingResult, setBookingResult] = useState<PublicBookingSummary | null>(null);

  // Sync external preselect props cleanly if changed on booking page
  useEffect(() => {
    if (preselect?.locationId && locations.some((l) => l.id === preselect.locationId)) {
      setLocationId(preselect.locationId);
    }
    if (preselect?.reasonId && reasons.some((r) => r.id === preselect.reasonId)) {
      setReasonId(preselect.reasonId);
    }
    if (preselect?.providerId && providers.some((p) => p.id === preselect.providerId)) {
      setProviderId(preselect.providerId);
    }
  }, [preselect?.locationId, preselect?.reasonId, preselect?.providerId, locations, reasons, providers]);

  const filteredProvidersForLocation = useMemo(() => {
    return providers.filter((p) => !locationId || !p.locationIds?.length || p.locationIds.includes(locationId));
  }, [providers, locationId]);

  const filteredReasons = useMemo(() => {
    const locProvIds = new Set(filteredProvidersForLocation.map((p) => p.id));
    return reasons.filter((r) => {
      if (!clinic.allowNewPatients && r.patientType === "new") return false;
      return r.providerIds.some((pid) => locProvIds.has(pid));
    });
  }, [reasons, filteredProvidersForLocation, clinic.allowNewPatients]);

  const selectedReason = useMemo(() => reasons.find((r) => r.id === reasonId) ?? null, [reasons, reasonId]);

  const eligibleProviders = useMemo(() => {
    return filteredProvidersForLocation.filter((p) => !selectedReason || selectedReason.providerIds.includes(p.id));
  }, [filteredProvidersForLocation, selectedReason]);

  // Compute dynamic step order cleanly
  const flowSteps = useMemo<StepKey[]>(() => {
    const list: StepKey[] = [];
    if (locations.length > 1) list.push("location");
    list.push("reason");
    if (!selectedReason || selectedReason.patientType === "both") {
      list.push("patient_type");
    }
    if (eligibleProviders.length > 1) {
      list.push("provider");
    }
    list.push("slot", "details");
    if (!verifiedEmail || verifiedEmail !== email.trim().toLowerCase()) {
      list.push("verify");
    }
    list.push("review");
    return list;
  }, [locations.length, selectedReason, eligibleProviders.length, verifiedEmail, email]);

  const [step, setStep] = useState<StepKey>(() => {
    if (locations.length > 1 && !preselect?.locationId) return "location";
    if (!preselect?.reasonId) return "reason";
    return "slot";
  });

  // Auto-select sole provider when filtered down to 1
  useEffect(() => {
    if (eligibleProviders.length === 1) {
      setProviderId(eligibleProviders[0].id);
    } else if (providerId !== "any" && !eligibleProviders.some((p) => p.id === providerId)) {
      setProviderId("any");
    }
  }, [eligibleProviders, providerId]);

  // Sync patientType if reason forces new or existing only
  useEffect(() => {
    if (selectedReason?.patientType === "new") setPatientType("new");
    if (selectedReason?.patientType === "existing") setPatientType("existing");
  }, [selectedReason?.patientType]);

  // Load 42-day availability map when entering slot step
  useEffect(() => {
    if (step !== "slot" || !reasonId) return;
    let active = true;
    setLoadingAvail(true);
    const fromKey = format(new Date(), "yyyy-MM-dd");
    publicApi
      .availability(clinic.slug, {
        reasonId,
        locationId: locationId || undefined,
        providerId: providerId || "any",
        from: fromKey,
        days: Math.min(clinic.bookingWindowDays || 42, 60),
        sessionId: sessionIdRef.current,
      })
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
      })
      .finally(() => {
        if (active) setLoadingAvail(false);
      });
    return () => {
      active = false;
    };
  }, [step, clinic.slug, clinic.bookingWindowDays, reasonId, locationId, providerId]);

  // Load slots for selectedDay
  useEffect(() => {
    if (step !== "slot" || !reasonId || !selectedDay) return;
    let active = true;
    setLoadingSlots(true);
    publicApi
      .slots(clinic.slug, {
        reasonId,
        locationId: locationId || undefined,
        providerId: providerId || "any",
        date: selectedDay,
        sessionId: sessionIdRef.current,
      })
      .then((list) => {
        if (!active) return;
        setDaySlots(list.map((s) => ({ start: toWall(s.start), providerId: s.providerId })));
      })
      .catch(() => {
        if (active) setDaySlots([]);
      })
      .finally(() => {
        if (active) setLoadingSlots(false);
      });
    return () => {
      active = false;
    };
  }, [step, clinic.slug, reasonId, locationId, providerId, selectedDay]);

  // Hold 5-minute countdown & expiry guard
  useEffect(() => {
    if (!holdExpiresAt) {
      setHoldRemainingSec(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.floor((holdExpiresAt - Date.now()) / 1000));
      setHoldRemainingSec(rem);
      if (rem === 0 && (step === "details" || step === "verify" || step === "review")) {
        setHoldId("");
        setHoldExpiresAt(0);
        setSelectedSlot(null);
        setHoldWarning(t(locale, "flow.holdExpired"));
        setStep("slot");
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [holdExpiresAt, step, locale]);

  // Resend verification timer
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = setInterval(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(id);
  }, [resendCooldown]);

  async function releaseCurrentHold() {
    if (!holdId) return;
    const prev = holdId;
    setHoldId("");
    setHoldExpiresAt(0);
    setSelectedSlot(null);
    await publicApi.releaseHold(clinic.slug, { holdId: prev, sessionId: sessionIdRef.current }).catch(() => undefined);
  }

  function goBack() {
    if (step === "details") {
      void releaseCurrentHold();
    }
    const idx = flowSteps.indexOf(step);
    if (idx > 0) {
      setStep(flowSteps[idx - 1]);
    }
  }

  async function handlePickSlot(slotStart: string, slotProviderId: string) {
    setHoldWarning(null);
    setSubmitError(null);
    try {
      const held = await publicApi.hold(clinic.slug, {
        reasonId,
        locationId: locationId || undefined,
        start: slotStart,
        providerId: providerId === "any" ? "any" : slotProviderId,
        sessionId: sessionIdRef.current,
      });
      setHoldId(held.id);
      setHoldExpiresAt(held.expiresAt);
      setSelectedSlot({ start: held.slot.start, providerId: held.slot.providerId });
      setProviderId(held.slot.providerId);
      trackBookingEvent("booking_started", { clinicSlug: clinic.slug, source: channel });
      setStep("details");
    } catch (e) {
      setHoldWarning(errorMessage(e));
    }
  }

  async function submitDetails(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!firstName.trim() || !lastName.trim() || !email.trim() || !phone.trim() || !dob) {
      setFormError(t(locale, "errors.requiredFields"));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError(t(locale, "errors.invalidEmail"));
      return;
    }
    if (!consentAccepted) {
      setFormError(t(locale, "errors.consentRequired"));
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (verifiedEmail === cleanEmail) {
      setStep("review");
      return;
    }

    setVerifyBusy(true);
    setVerifyError(null);
    try {
      const res = await publicApi.sendVerifyCode(clinic.slug, {
        email: cleanEmail,
        sessionId: sessionIdRef.current,
      });
      if (res.alreadyVerified) {
        setDevCode(null);
        setVerifiedEmail(cleanEmail);
        setStep("review");
      } else {
        setDevCode(res.devCode ?? null);
        setResendCooldown(res.resendAfterSec || 60);
        setStep("verify");
      }
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setVerifyBusy(false);
    }
  }

  async function handleResendCode() {
    if (resendCooldown > 0) return;
    setVerifyError(null);
    setVerifyBusy(true);
    try {
      const res = await publicApi.sendVerifyCode(clinic.slug, {
        email: email.trim().toLowerCase(),
        sessionId: sessionIdRef.current,
      });
      if (res.alreadyVerified) {
        setDevCode(null);
        setVerifiedEmail(email.trim().toLowerCase());
        setStep("review");
      } else {
        setDevCode(res.devCode ?? null);
        setResendCooldown(res.resendAfterSec || 60);
      }
    } catch (err) {
      setVerifyError(errorMessage(err));
    } finally {
      setVerifyBusy(false);
    }
  }

  async function handleConfirmVerify(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(verifyCode.trim())) {
      setVerifyError(t(locale, "errors.invalidCode"));
      return;
    }
    setVerifyBusy(true);
    setVerifyError(null);
    try {
      await publicApi.confirmVerifyCode(clinic.slug, {
        email: email.trim().toLowerCase(),
        sessionId: sessionIdRef.current,
        code: verifyCode.trim(),
      });
      setDevCode(null);
      setVerifiedEmail(email.trim().toLowerCase());
      setStep("review");
    } catch (err) {
      setVerifyError(errorMessage(err));
    } finally {
      setVerifyBusy(false);
    }
  }

  async function handleConfirmBooking() {
    if (!selectedSlot || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const isSelfPay = carrierName === "Self-pay" || !carrierName;
      const summary = await publicApi.book(clinic.slug, {
        locationId: locationId || undefined,
        reasonId,
        providerId: selectedSlot.providerId,
        start: selectedSlot.start,
        patientType,
        patient: {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          dob,
          gender: gender.trim() || undefined,
        },
        bookingForSomeoneElse: false,
        insurance: {
          hasInsurance: !isSelfPay,
          carrierName: isSelfPay ? undefined : carrierName,
          networkStatus: isSelfPay ? undefined : "in_network",
          subscriberId: isSelfPay ? undefined : memberId.trim() || undefined,
        },
        notes: notes.trim() || undefined,
        consentAccepted: true,
        holdId: holdId || undefined,
        sessionId: sessionIdRef.current,
        idempotencyKey,
        source: channel,
        referrerDomain: tracking?.referrerDomain,
        utm: tracking?.utm ?? {},
        website: honeypot,
      });
      setHoldExpiresAt(0);
      setHoldId("");
      setBookingResult(summary);
      setStep("success");
      trackBookingEvent("booking_completed", { clinicSlug: clinic.slug, source: channel });
      onBooked?.();
    } catch (err) {
      setSubmitError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  function downloadIcs() {
    if (!bookingResult) return;
    const startUtc = zonedWallToUtc(bookingResult.start, bookingResult.timeZone);
    const endUtc = zonedWallToUtc(bookingResult.end, bookingResult.timeZone);
    const content = generateAppointmentIcs({
      uid: bookingResult.id,
      startUtc,
      endUtc,
      summary: `${bookingResult.reasonName} at ${clinic.name}`,
      description: bookingResult.providerName ? `Provider: ${bookingResult.providerName}` : undefined,
      location: bookingResult.locationName || clinic.address || clinic.name,
      organizerName: clinic.name,
    });
    const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "appointment.ics";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function resetForAnotherBooking() {
    setSelectedSlot(null);
    setHoldId("");
    setHoldExpiresAt(0);
    setBookingResult(null);
    setNotes("");
    setIdempotencyKey(makeSessionId());
    setStep("reason");
  }

  const stepIndex = Math.max(0, flowSteps.indexOf(step));
  const selectedLocation = locations.find((l) => l.id === locationId) ?? locations[0];
  const selectedProviderObj = providers.find((p) => p.id === (selectedSlot?.providerId ?? providerId));

  const calendarDays = useMemo(() => {
    const base = new Date();
    const maxDays = Math.min(clinic.bookingWindowDays || 42, 42);
    return Array.from({ length: maxDays }, (_, i) => format(addDays(base, i), "yyyy-MM-dd"));
  }, [clinic.bookingWindowDays]);

  return (
    <div ref={rootRef} className="w-full space-y-5 text-[#1A2B2A]">
      {step !== "success" && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              {stepIndex > 0 && (
                <Button type="button" variant="ghost" size="sm" onClick={goBack} className="-ml-2 h-8 px-2">
                  <ChevronLeft className="mr-1 h-4 w-4" aria-hidden />
                  {t(locale, "common.back")}
                </Button>
              )}
              <span className="font-medium">
                {t(locale, "flow.stepOf", { current: stepIndex + 1, total: flowSteps.length })}
              </span>
            </div>
            {onClose && (
              <Button type="button" variant="ghost" size="icon" aria-label={t(locale, "common.close")} onClick={onClose}>
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={stepIndex + 1} aria-valuemax={flowSteps.length}>
            <div
              className="h-full transition-all"
              style={{ width: `${Math.round(((stepIndex + 1) / flowSteps.length) * 100)}%`, backgroundColor: brand }}
            />
          </div>
        </div>
      )}

      {holdRemainingSec > 0 && (step === "details" || step === "verify" || step === "review") && (
        <div className="flex items-center justify-between rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-950">
          <span className="flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" aria-hidden />
            {t(locale, "flow.holdTimer", {
              time: `${Math.floor(holdRemainingSec / 60)}:${String(holdRemainingSec % 60).padStart(2, "0")}`,
            })}
          </span>
          {selectedSlot && <span>{selectedSlot.start.replace("T", " at ")}</span>}
        </div>
      )}

      {holdWarning && (
        <div role="alert" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          {holdWarning}
        </div>
      )}

      {step === "location" && (
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold">{t(locale, "flow.locationTitle")}</h2>
            <p className="text-sm text-muted-foreground">{t(locale, "flow.locationSubtitle")}</p>
          </div>
          <div className="grid gap-3">
            {locations.map((loc) => (
              <button
                key={loc.id}
                type="button"
                onClick={() => {
                  setLocationId(loc.id);
                  setReasonId("");
                  setStep("reason");
                }}
                className="flex w-full items-start gap-3 rounded-lg border border-[#E2E5E1] bg-white p-4 text-left transition-colors hover:border-[#0D4F4B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D4F4B]"
              >
                <MapPin className="mt-0.5 h-5 w-5 shrink-0" style={{ color: brand }} aria-hidden />
                <div>
                  <p className="font-medium">{loc.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {[loc.address, loc.city, loc.country].filter(Boolean).join(", ")}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {step === "reason" && (
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold">{t(locale, "flow.reasonTitle")}</h2>
            <p className="text-sm text-muted-foreground">{t(locale, "flow.reasonSubtitle")}</p>
          </div>
          <div className="grid gap-3">
            {filteredReasons.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setReasonId(r.id);
                  if (r.patientType !== "both") {
                    setPatientType(r.patientType);
                    setStep(eligibleProviders.length > 1 ? "provider" : "slot");
                  } else {
                    setStep("patient_type");
                  }
                }}
                className="flex w-full items-center justify-between gap-3 rounded-lg border border-[#E2E5E1] bg-white p-4 text-left transition-colors hover:border-[#0D4F4B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D4F4B]"
              >
                <div>
                  <p className="font-medium">{r.name}</p>
                  {r.description && <p className="mt-0.5 text-xs text-muted-foreground">{r.description}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant="outline">{t(locale, "common.minutes", { minutes: r.duration })}</Badge>
                  {clinic.showPrices && r.price !== null && r.price !== undefined && (
                    <Badge variant="secondary">
                      {clinic.currency} {r.price}
                    </Badge>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {step === "patient_type" && (
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold">{t(locale, "flow.patientTypeTitle")}</h2>
            <p className="text-sm text-muted-foreground">{t(locale, "flow.patientTypeSubtitle")}</p>
          </div>
          {!clinic.allowNewPatients && (
            <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
              {t(locale, "flow.newPatientsDisabled")}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={!clinic.allowNewPatients}
              onClick={() => {
                setPatientType("new");
                setStep(eligibleProviders.length > 1 ? "provider" : "slot");
              }}
              className="rounded-lg border border-[#E2E5E1] bg-white p-4 text-left transition-colors hover:border-[#0D4F4B] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <p className="font-medium">{t(locale, "flow.newPatient")}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t(locale, "flow.newPatientDesc")}</p>
            </button>
            <button
              type="button"
              onClick={() => {
                setPatientType("existing");
                setStep(eligibleProviders.length > 1 ? "provider" : "slot");
              }}
              className="rounded-lg border border-[#E2E5E1] bg-white p-4 text-left transition-colors hover:border-[#0D4F4B]"
            >
              <p className="font-medium">{t(locale, "flow.existingPatient")}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t(locale, "flow.existingPatientDesc")}</p>
            </button>
          </div>
        </div>
      )}

      {step === "provider" && (
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold">{t(locale, "flow.providerTitle")}</h2>
            <p className="text-sm text-muted-foreground">{t(locale, "flow.providerSubtitle")}</p>
          </div>
          <div className="grid gap-3">
            <button
              type="button"
              onClick={() => {
                setProviderId("any");
                setStep("slot");
              }}
              className="flex w-full items-center gap-3 rounded-lg border border-[#E2E5E1] bg-white p-4 text-left transition-colors hover:border-[#0D4F4B]"
            >
              <Sparkles className="h-5 w-5 shrink-0" style={{ color: brand }} aria-hidden />
              <div>
                <p className="font-medium">{t(locale, "flow.anyAvailable")}</p>
                <p className="text-xs text-muted-foreground">{t(locale, "flow.anyAvailableDesc")}</p>
              </div>
            </button>
            {eligibleProviders.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setProviderId(p.id);
                  setStep("slot");
                }}
                className="flex w-full items-center gap-3 rounded-lg border border-[#E2E5E1] bg-white p-4 text-left transition-colors hover:border-[#0D4F4B]"
              >
                <Stethoscope className="h-5 w-5 shrink-0" style={{ color: brand }} aria-hidden />
                <div>
                  <p className="font-medium">{p.displayName}</p>
                  <p className="text-xs text-muted-foreground">
                    {[p.title, p.specialty, p.languages?.length ? p.languages.join(", ") : ""].filter(Boolean).join(" | ")}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {step === "slot" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold">{t(locale, "flow.slotTitle")}</h2>
              <p className="text-sm text-muted-foreground">{t(locale, "flow.slotSubtitle")}</p>
            </div>
            <Badge variant="outline">{t(locale, "common.clinicTimeZone", { timeZone: clinic.timeZone })}</Badge>
          </div>

          {loadingAvail ? (
            <p className="text-sm text-muted-foreground">{t(locale, "common.loading")}</p>
          ) : (
            <div className="grid grid-cols-7 gap-1.5">
              {calendarDays.slice(0, 28).map((day) => {
                const count = availability[day] ?? 0;
                const active = selectedDay === day;
                const parsedDay = fromWall(`${day}T00:00`);
                return (
                  <button
                    key={day}
                    type="button"
                    disabled={count === 0}
                    onClick={() => setSelectedDay(day)}
                    className={`flex flex-col items-center rounded-md border py-2 text-xs transition-colors ${
                      active
                        ? "border-transparent text-white"
                        : count > 0
                          ? "border-[#E2E5E1] bg-white hover:border-[#0D4F4B]"
                          : "border-transparent bg-muted/40 text-muted-foreground/50 cursor-not-allowed"
                    }`}
                    style={active ? { backgroundColor: brand } : undefined}
                    aria-label={`${day} (${count} open)`}
                  >
                    <span className="text-[10px] uppercase opacity-80">{format(parsedDay, "EEE")}</span>
                    <span className="font-semibold">{format(parsedDay, "d")}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="pt-2">
            {!selectedDay ? (
              <p className="text-sm text-muted-foreground">{t(locale, "flow.selectDatePrompt")}</p>
            ) : loadingSlots ? (
              <p className="text-sm text-muted-foreground">{t(locale, "common.loading")}</p>
            ) : daySlots.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t(locale, "flow.noSlotsOnDate")}</p>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {daySlots.map((s) => (
                  <Button
                    key={`${s.providerId}-${s.start}`}
                    type="button"
                    variant="outline"
                    className="justify-center border-[#E2E5E1] hover:border-[#0D4F4B]"
                    onClick={() => handlePickSlot(s.start, s.providerId)}
                  >
                    {format(fromWall(s.start), "h:mm a")}
                  </Button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {step === "details" && (
        <form onSubmit={submitDetails} className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold">{t(locale, "flow.detailsTitle")}</h2>
            <p className="text-sm text-muted-foreground">{t(locale, "flow.detailsSubtitle")}</p>
          </div>
          {formError && (
            <div role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              {formError}
            </div>
          )}

          {/* Hidden honeypot field */}
          <div className="sr-only" aria-hidden="true">
            <label htmlFor="kivi-hp">Leave empty</label>
            <input id="kivi-hp" type="text" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="bf-fn">{t(locale, "flow.firstName")} *</Label>
              <Input id="bf-fn" required value={firstName} onChange={(e) => setFirstName(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="bf-ln">{t(locale, "flow.lastName")} *</Label>
              <Input id="bf-ln" required value={lastName} onChange={(e) => setLastName(e.target.value)} />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="bf-email">{t(locale, "flow.email")} *</Label>
              <Input id="bf-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="bf-phone">{t(locale, "flow.phone")} *</Label>
              <Input id="bf-phone" type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="bf-dob">{t(locale, "flow.dob")} *</Label>
              <Input id="bf-dob" type="date" required value={dob} onChange={(e) => setDob(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="bf-gender">
                {t(locale, "flow.gender")} ({t(locale, "common.optional")})
              </Label>
              <Input id="bf-gender" value={gender} onChange={(e) => setGender(e.target.value)} />
            </div>
          </div>

          {(clinic.requireInsurance || insurances.length > 0) && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="bf-ins">
                  {t(locale, "flow.insuranceCarrier")} {clinic.requireInsurance ? "*" : ""}
                </Label>
                <select
                  id="bf-ins"
                  value={carrierName}
                  onChange={(e) => setCarrierName(e.target.value)}
                  className="mt-1 flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                >
                  {clinic.selfPayAccepted && <option value="Self-pay">{t(locale, "common.selfPay")}</option>}
                  {insurances.map((i) => (
                    <option key={i.id} value={i.name}>
                      {i.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="bf-mem">
                  {t(locale, "flow.memberId")} ({t(locale, "common.optional")})
                </Label>
                <Input id="bf-mem" value={memberId} onChange={(e) => setMemberId(e.target.value)} />
              </div>
            </div>
          )}

          <div>
            <Label htmlFor="bf-notes">
              {t(locale, "flow.notes")} ({t(locale, "common.optional")})
            </Label>
            <Textarea id="bf-notes" maxLength={500} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>

          <label className="flex items-start gap-2.5 text-xs text-muted-foreground cursor-pointer">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
            />
            <span>
              {t(locale, "flow.consentPrefix")}
              <a href="/privacy" target="_blank" rel="noreferrer" className="underline text-foreground">
                {t(locale, "flow.privacyPolicy")}
              </a>
              .
            </span>
          </label>

          <Button type="submit" className="w-full text-white" style={{ backgroundColor: brand }} disabled={verifyBusy}>
            {verifyBusy ? t(locale, "common.loading") : t(locale, "common.continue")}
          </Button>
        </form>
      )}

      {step === "verify" && (
        <form onSubmit={handleConfirmVerify} className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold">{t(locale, "flow.verifyTitle")}</h2>
            <p className="text-sm text-muted-foreground">{t(locale, "flow.verifySubtitle", { email: email.trim() })}</p>
          </div>
          {verifyError && (
            <div role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              {verifyError}
            </div>
          )}
          <div>
            <Label htmlFor="bf-code">{t(locale, "flow.verifyCodeLabel")}</Label>
            <Input
              id="bf-code"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              placeholder="123456"
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              className="mt-1 text-center font-mono text-lg tracking-widest"
            />
            {devCode && (
              <p className="mt-1.5 text-center font-mono text-xs text-amber-800">
                Test mode code: {devCode}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="button" variant="outline" size="sm" disabled={resendCooldown > 0 || verifyBusy} onClick={handleResendCode}>
              {resendCooldown > 0 ? t(locale, "flow.verifyResendWait", { seconds: resendCooldown }) : t(locale, "flow.verifySendButton")}
            </Button>
            <Button type="submit" className="text-white" style={{ backgroundColor: brand }} disabled={verifyBusy || verifyCode.length !== 6}>
              {verifyBusy ? t(locale, "common.loading") : t(locale, "flow.verifyCheckButton")}
            </Button>
          </div>
        </form>
      )}

      {step === "review" && (
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold">{t(locale, "flow.reviewTitle")}</h2>
            <p className="text-sm text-muted-foreground">{t(locale, "flow.reviewSubtitle")}</p>
          </div>
          {submitError && (
            <div role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              {submitError}
            </div>
          )}

          <Card className="border-[#E2E5E1]">
            <CardContent className="space-y-2 p-4 text-sm">
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-700">
                <ShieldCheck className="h-4 w-4" aria-hidden />
                {t(locale, "flow.verifyConfirmedBadge")}
              </div>
              {selectedLocation && (
                <p>
                  <strong>{selectedLocation.name}</strong>
                </p>
              )}
              <p>
                {selectedReason?.name} ({t(locale, "common.minutes", { minutes: selectedReason?.duration ?? 30 })})
              </p>
              <p>{selectedProviderObj?.displayName}</p>
              {selectedSlot && (
                <p className="font-medium">
                  {format(fromWall(selectedSlot.start), "EEE, MMM d, yyyy 'at' h:mm a")} ({clinic.timeZone})
                </p>
              )}
              <p className="text-muted-foreground">
                {firstName} {lastName} | {email}
              </p>
            </CardContent>
          </Card>

          <Button
            type="button"
            className="w-full text-white"
            style={{ backgroundColor: brand }}
            disabled={submitting}
            onClick={handleConfirmBooking}
          >
            <Check className="mr-2 h-4 w-4" aria-hidden />
            {submitting ? t(locale, "flow.submitting") : t(locale, "flow.confirmBooking")}
          </Button>
        </div>
      )}

      {step === "success" && bookingResult && (
        <div className="space-y-4 py-2 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            {bookingResult.status === "confirmed" ? <CalendarCheck2 className="h-6 w-6" /> : <UserCheck className="h-6 w-6" />}
          </div>
          <div>
            <h2 className="text-xl font-semibold">
              {bookingResult.status === "confirmed" ? t(locale, "success.confirmedTitle") : t(locale, "success.pendingTitle")}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {bookingResult.status === "confirmed" ? t(locale, "success.confirmedNext") : t(locale, "success.pendingNext")}
            </p>
          </div>

          <Card className="border-[#E2E5E1] text-left">
            <CardContent className="space-y-1.5 p-4 text-sm">
              <p className="font-medium">{bookingResult.reasonName}</p>
              <p>{bookingResult.providerName}</p>
              <p>{bookingResult.locationName}</p>
              <p className="flex items-center gap-1.5 font-medium pt-1">
                <CalendarDays className="h-4 w-4" style={{ color: brand }} aria-hidden />
                {format(fromWall(bookingResult.start), "EEE, MMM d, yyyy 'at' h:mm a")} ({bookingResult.timeZone})
              </p>
            </CardContent>
          </Card>

          <p className="text-xs text-muted-foreground">{t(locale, "success.manageNote")}</p>

          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <Button type="button" variant="outline" size="sm" onClick={downloadIcs}>
              <Download className="mr-2 h-4 w-4" aria-hidden />
              {t(locale, "success.addToCalendar")}
            </Button>
            <Button type="button" size="sm" className="text-white" style={{ backgroundColor: brand }} onClick={resetForAnotherBooking}>
              {t(locale, "success.bookAnother")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
