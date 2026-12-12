import { notFound } from "next/navigation";
import { FEATURES } from "@/lib/features";
import { TestModeBadge } from "@/components/shared/test-mode-badge";

export const dynamic = "force-dynamic";

export default function ClinicRootLayout({ children }: { children: React.ReactNode }) {
  if (!FEATURES.clinicPanel) notFound();
  return (
    <>
      {children}
      <TestModeBadge />
    </>
  );
}
