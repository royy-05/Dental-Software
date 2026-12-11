"use client";

import { useEffect, useRef } from "react";
import type { PublicBundle } from "@/lib/api/public";
import { t, type PatientLocale } from "@/i18n/patient";
import { BookingFlow } from "@/components/widget/booking-flow";
import { Card, CardContent } from "@/components/ui/card";

export function WidgetClient({
  bundle,
  locale = "en",
  preselect,
  tracking,
}: {
  bundle: PublicBundle;
  locale?: PatientLocale;
  preselect?: { locationId?: string; reasonId?: string; providerId?: string };
  tracking?: { referrerDomain?: string; utm?: { source?: string; medium?: string; campaign?: string } };
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof window === "undefined" || window.parent === window) return;
    const postResize = () => {
      const h = el.scrollHeight + 24;
      window.parent.postMessage({ type: "kivi:resize", height: h }, "*");
    };
    postResize();
    const obs = new ResizeObserver(postResize);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  if (bundle.status !== "live") {
    return (
      <div ref={wrapRef} className="min-h-screen bg-[#F7F6F2] p-4 flex items-center justify-center">
        <Card className="w-full max-w-md border-[#E2E5E1]">
          <CardContent className="p-6 text-center space-y-3">
            <h1 className="text-lg font-semibold">{t(locale, "page.notAvailableTitle")}</h1>
            <p className="text-sm text-muted-foreground">{t(locale, "page.notAvailableBody")}</p>
            <div className="pt-2 text-sm space-y-1">
              <p className="font-medium">{bundle.clinic.name}</p>
              {bundle.clinic.phone && <p>{bundle.clinic.phone}</p>}
              {bundle.clinic.email && <p>{bundle.clinic.email}</p>}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div ref={wrapRef} lang={locale} className="min-h-screen bg-white p-4 sm:p-6">
      <div className="mx-auto max-w-xl space-y-4">
        <div className="border-b pb-3">
          <p className="text-base font-semibold text-[#1A2B2A]">{bundle.clinic.name}</p>
          {bundle.clinic.welcomeText && <p className="mt-0.5 text-xs text-muted-foreground">{bundle.clinic.welcomeText}</p>}
        </div>
        <BookingFlow
          bundle={bundle}
          channel="widget"
          locale={locale}
          preselect={preselect}
          tracking={tracking}
          onBooked={() => {
            if (typeof window !== "undefined" && window.parent !== window) {
              window.parent.postMessage({ type: "kivi:booked" }, "*");
            }
          }}
        />
        <p className="pt-2 text-center text-[11px] text-muted-foreground">{bundle.platform.poweredByText}</p>
      </div>
    </div>
  );
}
