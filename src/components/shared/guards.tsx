"use client";

import Link from "next/link";
import { notFound } from "next/navigation";
import { Lock } from "lucide-react";
import type { FeatureKey } from "@/types";
import type { Permission } from "@/lib/permissions";
import { useCan, useClinicBundle, useFeature, useMe } from "@/lib/api/session";
import { LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";

export { useCan, useFeature };

export function NoAccess({ title = "You don't have access to this page", body }: { title?: string; body?: string }) {
  const me = useMe().data;
  const href = me?.platformRole ? "/admin" : "/clinic";
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
      <div className="rounded-full bg-muted p-3">
        <Lock className="h-6 w-6 text-muted-foreground" aria-hidden />
      </div>
      <h1 className="text-lg font-semibold">{title}</h1>
      <p className="text-sm text-muted-foreground">{body ?? "Your account role does not include this module."}</p>
      <Button asChild variant="outline">
        <Link href={href}>{me?.platformRole ? "Back to Admin" : "Back to Clinic"}</Link>
      </Button>
    </div>
  );
}

/**
 * Clinic tab guard: renders 404 (notFound()) when the active clinic role lacks `perm`
 * so forbidden URLs return a real 404 page instead of leaking tab presence.
 */
export function RequireClinicPermission({ perm, children }: { perm: Permission; children: React.ReactNode }) {
  const me = useMe();
  const can = useCan();
  if (me.isLoading) return <LoadingState label="Checking clinic permissions..." />;
  if (!me.data?.user || !can(perm)) {
    notFound();
  }
  return <>{children}</>;
}

/** Page-level guard: renders NoAccess when the current role lacks the permission. */
export function RequirePermission({ perm, feature, children }: { perm: Permission; feature?: FeatureKey; children: React.ReactNode }) {
  const me = useMe();
  const allowed = useCan()(perm);
  const featureOn = useFeature(feature ?? "file_uploads");
  const bundle = useClinicBundle();
  if (me.isLoading || (feature && bundle.isLoading)) return <LoadingState />;
  if (!allowed) return <NoAccess />;
  if (feature && !featureOn) {
    return <NoAccess title="This module is not enabled" body="Your plan does not include this module. Contact platform support for details." />;
  }
  return <>{children}</>;
}
