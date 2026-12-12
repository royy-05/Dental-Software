"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { signIn } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, UserPlus } from "lucide-react";
import { api } from "@/lib/api/client";
import { ROLE_LABELS, type Role } from "@/types";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingState } from "@/components/shared/states";
import { SetPasswordForm } from "@/components/shared/set-password-form";

interface InviteDescription {
  email: string;
  name: string;
  role: string;
  kind: "platform" | "clinic_owner";
  clinicName?: string | null;
  invitedByName?: string;
  expiresAt?: string;
}

export default function AdminInviteAcceptPage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const [done, setDone] = useState<"platform" | "clinic_owner" | null>(null);

  const invite = useQuery({
    queryKey: ["invite", token],
    queryFn: () => api<InviteDescription>(`/api/auth/invite/${token}`),
    retry: false,
  });

  return (
    <main id="main" className="min-h-screen bg-[#F7F6F2] px-4 py-12 text-[#1A2B2A]">
      <div className="mx-auto max-w-md">
        <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-[#0B2E2B]">
          <ArrowLeft className="h-4 w-4 text-[#0D4F4B]" aria-hidden />
          Kivi Health
        </Link>

        <Card className="mt-6 border-[#DCE1DC] bg-white shadow-sm">
          <CardContent className="p-6 sm:p-8">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0B2E2B] text-white">
                <UserPlus className="h-5 w-5" aria-hidden />
              </div>
              <div>
                <h1 className="text-xl font-bold text-[#0B2E2B]">Accept your invitation</h1>
                <p className="text-xs text-[#526563]">Set your name and password to activate access</p>
              </div>
            </div>

            <div className="mt-6">
              {invite.isLoading && <LoadingState label="Validating invitation link..." />}
              {invite.isError && (
                <ErrorState
                  title="Invitation unavailable"
                  message="This invite link is invalid, revoked, already used or expired. Ask an administrator to resend it."
                />
              )}

              {invite.data && !done && (
                <>
                  <div className="mb-5 rounded-xl border border-[#DCE1DC] bg-[#F7F6F2] p-3.5 text-sm text-[#314543]">
                    <p>
                      Account: <strong className="text-[#0B2E2B]">{invite.data.email}</strong>
                    </p>
                    <p className="mt-1 text-xs text-[#526563]">
                      Role: {ROLE_LABELS[invite.data.role as Role] ?? invite.data.role}
                      {invite.data.clinicName ? ` at ${invite.data.clinicName}` : ""}
                      {invite.data.invitedByName ? ` (invited by ${invite.data.invitedByName})` : ""}
                    </p>
                  </div>

                  <SetPasswordForm
                    withName
                    defaultName={invite.data.name}
                    cta="Activate account"
                    onSubmit={async ({ password, name }) => {
                      const invited = await api<{ ok: boolean; requireTwoFactorSetup?: boolean }>(`/api/auth/invite/${token}`, {
                        body: { password, name },
                      });
                      if (invite.data.kind === "platform") {
                        const res = await signIn("credentials", {
                          email: invite.data.email,
                          password,
                          redirect: false,
                        });
                        if (!res?.error) {
                          router.push(invited.requireTwoFactorSetup === false ? "/admin" : "/admin/login?setup=2fa");
                          return;
                        }
                      }
                      setDone(invite.data.kind);
                    }}
                  />
                </>
              )}

              {done && (
                <div className="space-y-4 text-sm" role="status">
                  <p className="text-[#273B39]">
                    {done === "clinic_owner"
                      ? "Your clinic owner credentials have been saved. Clinic panel sign-in opens in our next release."
                      : "Your account is active. Continue to set up two-factor authentication."}
                  </p>
                  <Button asChild className="w-full bg-[#0D4F4B] hover:bg-[#0B2E2B]">
                    <Link href={done === "clinic_owner" ? "/clinic/login" : "/admin/login"}>
                      {done === "clinic_owner" ? "Go to Clinic Login status" : "Sign in & set up 2FA"}
                    </Link>
                  </Button>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
