import { redirect } from "next/navigation";

export default async function LegacyInviteRedirect({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  redirect(`/admin/invite/${token}`);
}
