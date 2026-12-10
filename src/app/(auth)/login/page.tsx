import { redirect } from "next/navigation";
import { FEATURES } from "@/lib/features";

export default async function LegacyLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const sp = await searchParams;
  if (sp.next?.startsWith("/admin")) {
    redirect(`/admin/login?next=${encodeURIComponent(sp.next)}`);
  }
  if (!FEATURES.clinicLogin) {
    redirect("/clinic/login");
  }
  redirect("/admin/login");
}
