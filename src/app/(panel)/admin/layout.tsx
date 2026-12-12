import { AdminShell } from "@/components/admin/shell";
import { IdleTimeout } from "@/components/shared/idle-timeout";
import { TestModeBadge } from "@/components/shared/test-mode-badge";
import { isTestMode } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const testMode = isTestMode();
  return (
    <AdminShell>
      <IdleTimeout testMode={testMode} />
      <TestModeBadge />
      {children}
    </AdminShell>
  );
}
