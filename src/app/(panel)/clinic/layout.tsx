import { notFound } from "next/navigation";
import { FEATURES } from "@/lib/features";
import { ClinicShell } from "@/components/clinic/shell";
import { IdleTimeout } from "@/components/shared/idle-timeout";

export default function ClinicLayout({ children }: { children: React.ReactNode }) {
  if (!FEATURES.clinicPanel) notFound();
  return (
    <ClinicShell>
      <IdleTimeout />
      {children}
    </ClinicShell>
  );
}
