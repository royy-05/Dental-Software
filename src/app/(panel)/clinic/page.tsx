import Link from "next/link";
import { redirect } from "next/navigation";
import { Building2, ArrowRight, ShieldAlert } from "lucide-react";
import { auth } from "@/auth";
import { loadSession } from "@/server/auth/context";
import { withPlatform } from "@/server/db";
import { ROLE_LABELS } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function ClinicIndexPage() {
  const session = await auth();
  const sid = (session as unknown as { sid?: string } | null)?.sid;
  const ctx = sid ? await loadSession(sid, { ip: "ssr", touch: false }) : null;
  if (!ctx) redirect("/clinic/login");
  if (ctx.needsTwoFactorSetup) redirect("/clinic/login?setup=2fa");
  if (ctx.impersonation) redirect(`/clinic/${ctx.impersonation.clinicSlug}`);

  const clinics = ctx.memberships.length
    ? await withPlatform((tx) =>
        tx.clinic.findMany({
          where: { id: { in: ctx.memberships.map((m) => m.clinicId) }, deletedAt: null, status: { not: "suspended" } },
          select: { id: true, name: true, slug: true },
        }),
      )
    : [];
  const clinicMap = new Map(clinics.map((c) => [c.id, c]));
  const workspaces = ctx.memberships
    .map((m) => {
      const c = clinicMap.get(m.clinicId);
      return c ? { clinicId: c.id, clinicSlug: c.slug, clinicName: c.name, role: m.role } : null;
    })
    .filter((w): w is NonNullable<typeof w> => w !== null);

  if (workspaces.length === 1) {
    redirect(`/clinic/${workspaces[0].clinicSlug}`);
  }

  if (workspaces.length === 0) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F6F2] p-6">
        <Card className="w-full max-w-md border-[#E2E5E1]">
          <CardHeader>
            <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <CardTitle>No active clinic workspaces</CardTitle>
            <CardDescription>
              {ctx.platformRole
                ? "Platform staff accounts manage clinics from the Super Admin panel or launch read-only impersonation from there."
                : "Your account does not belong to any active clinic workspace, or your clinic access is currently suspended."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            {ctx.platformRole ? (
              <Button asChild className="bg-[#0D4F4B] hover:bg-[#0B2E2B]">
                <Link href="/admin">Go to Super Admin</Link>
              </Button>
            ) : (
              <Button asChild variant="outline">
                <Link href="/clinic/login">Back to clinic sign-in</Link>
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F6F2] px-4 py-12">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#1A2B2A]">Select a clinic</h1>
            <p className="mt-1 text-sm text-muted-foreground">Choose which clinic workspace you want to open.</p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/clinic/login">Switch account</Link>
          </Button>
        </div>

        <div className="grid gap-3">
          {workspaces.map((m) => (
            <Link key={m.clinicId} href={`/clinic/${m.clinicSlug}`} className="group block">
              <Card className="border-[#E2E5E1] transition-colors group-hover:border-[#0D4F4B]">
                <CardContent className="flex items-center justify-between p-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#0B2E2B] text-white">
                      <Building2 className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[#1A2B2A]">{m.clinicName}</p>
                      <p className="text-xs text-muted-foreground">/clinic/{m.clinicSlug}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <Badge variant="outline">{ROLE_LABELS[m.role]}</Badge>
                    <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
