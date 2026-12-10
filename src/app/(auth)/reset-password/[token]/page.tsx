import { redirect } from "next/navigation";

export default async function LegacyResetPasswordRedirect({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  redirect(`/admin/reset-password/${token}`);
}
