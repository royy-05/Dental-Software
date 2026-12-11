"use client";

import { useRef, useState } from "react";
import { CalendarDays, Clock, Globe, Mail, MapPin, Phone, ShieldCheck, Stethoscope } from "lucide-react";
import type { PublicBundle } from "@/lib/api/public";
import { t, type PatientLocale } from "@/i18n/patient";
import { BookingFlow } from "@/components/widget/booking-flow";
import { safeBrandColor } from "@/components/widget/contrast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function PublicBookingPageClient({
  bundle,
  locale = "en",
  tracking,
}: {
  bundle: PublicBundle;
  locale?: PatientLocale;
  tracking?: { referrerDomain?: string; utm?: { source?: string; medium?: string; campaign?: string } };
}) {
  const { clinic, locations, reasons, providers, insurances } = bundle;
  const brand = safeBrandColor(clinic.primaryColor);
  const flowAnchorRef = useRef<HTMLDivElement | null>(null);

  const [flowOpen, setFlowOpen] = useState(false);
  const [preselect, setPreselect] = useState<{ locationId?: string; reasonId?: string; providerId?: string }>({});

  function startBooking(nextPreselect: { locationId?: string; reasonId?: string; providerId?: string } = {}) {
    setPreselect(nextPreselect);
    setFlowOpen(true);
    setTimeout(() => {
      flowAnchorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
  }

  if (bundle.status !== "live") {
    return (
      <div lang={locale} className="min-h-screen bg-[#F7F6F2] px-4 py-16">
        <div className="mx-auto max-w-lg">
          <Card className="border-[#E2E5E1]">
            <CardHeader className="text-center">
              {clinic.logoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={clinic.logoUrl} alt={clinic.name} className="mx-auto mb-3 h-14 w-14 rounded-lg object-cover" />
              )}
              <CardTitle className="text-xl">{clinic.name}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-center">
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
                <p className="font-semibold text-amber-950">{t(locale, "page.notAvailableTitle")}</p>
                <p className="mt-1 text-sm text-amber-900">{t(locale, "page.notAvailableBody")}</p>
              </div>
              <div className="space-y-1.5 pt-2 text-sm text-muted-foreground">
                {clinic.phone && (
                  <p className="flex items-center justify-center gap-2">
                    <Phone className="h-4 w-4" aria-hidden />
                    <a href={`tel:${clinic.phone}`} className="underline text-foreground">
                      {clinic.phone}
                    </a>
                  </p>
                )}
                {clinic.email && (
                  <p className="flex items-center justify-center gap-2">
                    <Mail className="h-4 w-4" aria-hidden />
                    <a href={`mailto:${clinic.email}`} className="underline text-foreground">
                      {clinic.email}
                    </a>
                  </p>
                )}
                {clinic.address && (
                  <p className="flex items-center justify-center gap-2">
                    <MapPin className="h-4 w-4" aria-hidden />
                    <span>{clinic.address}</span>
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div lang={locale} className="min-h-screen bg-[#F7F6F2] text-[#1A2B2A]">
      <header className="border-b border-[#E2E5E1] bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 sm:px-6">
          <div className="flex items-center gap-4 min-w-0">
            {clinic.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={clinic.logoUrl} alt={clinic.name} className="h-14 w-14 rounded-lg border object-cover" />
            ) : (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg text-base font-bold text-white" style={{ backgroundColor: brand }}>
                {clinic.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-2xl font-bold tracking-tight truncate">{clinic.name}</h1>
              <p className="text-sm text-muted-foreground capitalize">
                {clinic.specialty} clinic {locations[0]?.city ? `| ${locations[0].city}` : ""}
              </p>
            </div>
          </div>

          <Button size="lg" className="text-white" style={{ backgroundColor: brand }} onClick={() => startBooking({})}>
            <CalendarDays className="mr-2 h-4 w-4" aria-hidden />
            {t(locale, "page.bookAppointment")}
          </Button>
        </div>
      </header>

      <main id="main" className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-12">
        <div className="space-y-8 lg:col-span-7">
          {clinic.aboutText && (
            <Card className="border-[#E2E5E1]">
              <CardHeader>
                <CardTitle className="text-base">{t(locale, "page.aboutTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground whitespace-pre-wrap">{clinic.aboutText}</CardContent>
            </Card>
          )}

          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base">{t(locale, "page.reasonsTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="divide-y">
              {reasons.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div>
                    <p className="font-medium text-sm">{r.name}</p>
                    {r.description && <p className="text-xs text-muted-foreground">{r.description}</p>}
                    <div className="mt-1 flex items-center gap-2">
                      <Badge variant="outline">{t(locale, "common.minutes", { minutes: r.duration })}</Badge>
                      {clinic.showPrices && r.price !== null && r.price !== undefined && (
                        <Badge variant="secondary">
                          {clinic.currency} {r.price}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => startBooking({ reasonId: r.id })}>
                    {t(locale, "page.bookReason")}
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base">{t(locale, "page.providersTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              {providers.map((p) => (
                <div key={p.id} className="flex flex-col justify-between gap-3 rounded-lg border border-[#E2E5E1] bg-white p-4">
                  <div className="space-y-2">
                    <div className="flex items-center gap-3">
                      {p.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.photoUrl} alt={p.displayName} className="h-11 w-11 rounded-full object-cover border" />
                      ) : (
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">
                          <Stethoscope className="h-5 w-5" style={{ color: brand }} aria-hidden />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-medium text-sm truncate">{p.displayName}</p>
                        {(p.title || p.specialty) && (
                          <p className="text-xs text-muted-foreground truncate">
                            {[p.title, p.specialty].filter(Boolean).join(" | ")}
                          </p>
                        )}
                      </div>
                    </div>
                    {p.languages?.length > 0 && (
                      <p className="text-xs text-muted-foreground">Languages: {p.languages.join(", ")}</p>
                    )}
                    {clinic.showBios && p.bio && <p className="text-xs text-muted-foreground line-clamp-3">{p.bio}</p>}
                  </div>
                  <Button size="sm" variant="outline" className="w-full" onClick={() => startBooking({ providerId: p.id })}>
                    {t(locale, "page.bookWith", { name: p.displayName })}
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>

          <div className="grid gap-6 sm:grid-cols-2">
            <Card className="border-[#E2E5E1]">
              <CardHeader>
                <CardTitle className="text-base">{t(locale, "page.locationsTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                {locations.map((loc) => (
                  <div key={loc.id} className="space-y-1">
                    <p className="font-medium">{loc.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {[loc.address, loc.city, loc.country].filter(Boolean).join(", ")}
                    </p>
                    {loc.phone && <p className="text-xs text-muted-foreground">{loc.phone}</p>}
                    {loc.email && <p className="text-xs text-muted-foreground">{loc.email}</p>}
                    {loc.mapLink && (
                      <a href={loc.mapLink} target="_blank" rel="noreferrer" className="inline-block text-xs underline" style={{ color: brand }}>
                        {t(locale, "page.viewMap")}
                      </a>
                    )}
                  </div>
                ))}
                {clinic.website && (
                  <p className="pt-2 text-xs text-muted-foreground flex items-center gap-1.5">
                    <Globe className="h-3.5 w-3.5" aria-hidden />
                    <a href={clinic.website} target="_blank" rel="noreferrer" className="underline">
                      {clinic.website}
                    </a>
                  </p>
                )}
              </CardContent>
            </Card>

            <Card className="border-[#E2E5E1]">
              <CardHeader>
                <CardTitle className="text-base">{t(locale, "page.hoursTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5 text-xs">
                {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                  const h = clinic.hours[d as 0 | 1 | 2 | 3 | 4 | 5 | 6];
                  return (
                    <div key={d} className="flex justify-between">
                      <span className="font-medium">{WEEKDAY_NAMES[d]}</span>
                      <span className="text-muted-foreground">
                        {h?.enabled ? `${h.start} - ${h.end}` : t(locale, "page.closed")}
                      </span>
                    </div>
                  );
                })}
                {(clinic.selfPayAccepted || insurances.length > 0) && (
                  <div className="pt-4 border-t mt-3">
                    <p className="font-semibold text-xs mb-1.5">{t(locale, "page.insurancesTitle")}</p>
                    <div className="flex flex-wrap gap-1">
                      {clinic.selfPayAccepted && <Badge variant="secondary">{t(locale, "common.selfPay")}</Badge>}
                      {insurances.slice(0, 8).map((i) => (
                        <Badge key={i.id} variant="outline">
                          {i.name}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>

        <div ref={flowAnchorRef} className="lg:col-span-5">
          <Card className="sticky top-6 border-[#E2E5E1] shadow-sm">
            <CardHeader className="border-b bg-white">
              <CardTitle className="text-base flex items-center gap-2">
                <Clock className="h-4 w-4" style={{ color: brand }} aria-hidden />
                {t(locale, "page.bookAppointment")}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5">
              {flowOpen ? (
                <BookingFlow
                  bundle={bundle}
                  channel="booking_page"
                  locale={locale}
                  preselect={preselect}
                  tracking={tracking}
                />
              ) : (
                <div className="space-y-4 py-4 text-center">
                  <ShieldCheck className="mx-auto h-8 w-8" style={{ color: brand }} aria-hidden />
                  <p className="text-sm text-muted-foreground">
                    {clinic.welcomeText || "Choose your visit reason, preferred clinician, and an open time slot in seconds."}
                  </p>
                  <Button className="w-full text-white" style={{ backgroundColor: brand }} onClick={() => startBooking({})}>
                    {t(locale, "page.bookAppointment")}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </main>

      <footer className="border-t border-[#E2E5E1] bg-white py-6 text-center text-xs text-muted-foreground">
        {bundle.platform.poweredByText}
      </footer>
    </div>
  );
}
