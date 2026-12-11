/**
 * Clean tracking hook for future automation/analytics integration (Google Ads, Meta Pixel, GA4).
 * Intentionally no-ops in Phase C and emits ZERO patient data or internal database identifiers.
 */
export type BookingTrackingEvent = "booking_started" | "booking_completed";

export function trackBookingEvent(
  event: BookingTrackingEvent,
  meta: { clinicSlug: string; source: "widget" | "booking_page" },
): void {
  void event;
  void meta;
  // Next phase hook: forward non-PHI conversion event when configured by clinic.
}
