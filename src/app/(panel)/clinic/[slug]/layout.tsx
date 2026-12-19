import { notFound, redirect } from "next/navigation";
import { resolveClinicSlugForUser } from "@/server/services/clinic-slug";
import { ClinicShell } from "@/components/clinic/shell";
import { isTestMode } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function ClinicSlugLayout({
  params,
  children,
}: {
  params: Promise<{ slug: string }>;
  children: React.ReactNode;
}) {
  const { slug } = await params;
  const resolved = await resolveClinicSlugForUser(slug);

  if (resolved.kind === "unauthenticated") redirect("/clinic/login");
  if (resolved.kind === "needs_2fa") redirect("/clinic/login?setup=2fa");
  if (resolved.kind === "redirect") redirect(`/clinic/${resolved.currentSlug}`);
  if (resolved.kind === "not_found") notFound();

  return (
    <ClinicShell
      testMode={isTestMode()}
      clinic={{
        clinicId: resolved.data.clinic.id,
        slug: resolved.data.clinic.slug,
        clinicName: resolved.data.clinic.name,
        role: resolved.data.role,
        isDemo: resolved.data.clinic.isDemo,
      }}
    >
      {children}
    </ClinicShell>
  );
}
