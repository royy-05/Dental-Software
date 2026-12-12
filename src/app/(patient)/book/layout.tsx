import { TestModeBadge } from "@/components/shared/test-mode-badge";

export const dynamic = "force-dynamic";

export default function BookingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <TestModeBadge />
    </>
  );
}
