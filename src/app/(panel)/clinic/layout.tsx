import { notFound } from "next/navigation";
import { FEATURES } from "@/lib/features";

export default function ClinicRootLayout({ children }: { children: React.ReactNode }) {
  if (!FEATURES.clinicPanel) notFound();
  return <>{children}</>;
}
