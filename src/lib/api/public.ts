"use client";

import { useQuery } from "@tanstack/react-query";
import type { PublicBundle } from "@/server/services/public";
import type { Slot } from "@/lib/slots";
import { fromWall } from "@/lib/time";
import { api } from "./client";
import type { SlotDto } from "./clinic";

export type { PublicBundle };
export const toSlot = (s: SlotDto): Slot => ({
  start: fromWall(s.start),
  end: fromWall(s.end),
  providerId: s.providerId,
  operatoryId: s.locationId,
});

export function usePublicClinic(slug: string | undefined, channel: "booking_page" | "widget" = "booking_page") {
  return useQuery({
    queryKey: ["public", "clinic", slug, channel],
    queryFn: () => api<PublicBundle & { redirectToSlug?: string }>(`/api/public/clinics/${slug}?channel=${channel}`),
    enabled: !!slug,
    staleTime: 60_000,
    retry: false,
  });
}

export interface PublicBookingSummary {
  id: string;
  status: string;
  start: string;
  end: string;
  timeZone: string;
  locationName: string;
  providerName: string;
  reasonName: string;
  duration: number;
  idempotencyReused?: boolean;
}

export interface ManageView {
  clinic: {
    name: string;
    slug: string;
    phone: string;
    email: string;
    address: string;
    timeZone: string;
    primaryColor: string;
    logoUrl: string;
  };
  appointment: {
    id: string;
    start: string;
    end: string;
    status: string;
    reasonId: string;
    providerId: string;
    locationId: string | null;
    patientName: string;
  };
  reason: { id: string; name: string; duration: number } | null;
  provider: { id: string; displayName: string; specialty: string } | null;
  location: { id: string; name: string; address: string; city: string; mapLink: string } | null;
  providers: { id: string; displayName: string; specialty: string }[];
  cutoffHours: number;
  canModify: boolean;
  cutoffMessage: string | null;
}

export const publicApi = {
  availability: (
    slug: string,
    p: { reasonId: string; locationId?: string; from: string; days?: number; providerId?: string; sessionId?: string },
  ) =>
    api<Record<string, number>>(
      `/api/public/clinics/${slug}/availability?${new URLSearchParams(
        Object.entries(p)
          .filter(([, v]) => v !== undefined && v !== "")
          .map(([k, v]) => [k, String(v)]),
      )}`,
    ),
  slots: async (
    slug: string,
    p: { reasonId: string; locationId?: string; date: string; providerId?: string; sessionId?: string },
  ) =>
    (
      await api<SlotDto[]>(
        `/api/public/clinics/${slug}/slots?${new URLSearchParams(
          Object.entries(p)
            .filter(([, v]) => v !== undefined && v !== "")
            .map(([k, v]) => [k, String(v)]),
        )}`,
      )
    ).map(toSlot),
  hold: (slug: string, body: { reasonId: string; locationId?: string; start: string; providerId: string; sessionId: string }) =>
    api<{ id: string; expiresAt: number; slot: SlotDto }>(`/api/public/clinics/${slug}/holds`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  releaseHold: (slug: string, body: { holdId: string; sessionId: string }) =>
    api(`/api/public/clinics/${slug}/holds`, { method: "DELETE", body: JSON.stringify(body) }),
  sendVerifyCode: (slug: string, body: { email: string; sessionId: string }) =>
    api<{ ok: true; alreadyVerified: boolean; resendAfterSec: number; devCode?: string }>(`/api/public/clinics/${slug}/verify/send`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  confirmVerifyCode: (slug: string, body: { email: string; sessionId: string; code: string }) =>
    api<{ verified: true }>(`/api/public/clinics/${slug}/verify/confirm`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  book: (slug: string, body: unknown) =>
    api<PublicBookingSummary>(`/api/public/clinics/${slug}/bookings`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  manage: (token: string) => api<ManageView>(`/api/public/manage/${token}`),
  manageAvailability: (token: string, p: { from: string; days?: number; providerId?: string }) =>
    api<Record<string, number>>(
      `/api/public/manage/${token}/availability?${new URLSearchParams(
        Object.entries(p)
          .filter(([, v]) => v !== undefined && v !== "")
          .map(([k, v]) => [k, String(v)]),
      )}`,
    ),
  manageSlots: async (token: string, p: { date: string; providerId?: string }) =>
    (
      await api<SlotDto[]>(
        `/api/public/manage/${token}/slots?${new URLSearchParams(
          Object.entries(p)
            .filter(([, v]) => v !== undefined && v !== "")
            .map(([k, v]) => [k, String(v)]),
        )}`,
      )
    ).map(toSlot),
  reschedule: (token: string, body: { start: string; providerId: string }) =>
    api<{ ok: true; start: string; end: string; providerId: string; status: string }>(`/api/public/manage/${token}/reschedule`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  cancel: (token: string, body: { note?: string }) =>
    api<{ ok: true; status: string }>(`/api/public/manage/${token}/cancel`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
};

export function useManageView(token: string | undefined) {
  return useQuery({
    queryKey: ["public", "manage", token],
    queryFn: () => publicApi.manage(token!),
    enabled: !!token,
    retry: false,
    staleTime: 0,
  });
}
