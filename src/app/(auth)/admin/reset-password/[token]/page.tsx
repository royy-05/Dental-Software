"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { api } from "@/lib/api/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SetPasswordForm } from "@/components/shared/set-password-form";

export default function AdminResetPasswordPage() {
  const { token } = useParams<{ token: string }>();
  const [done, setDone] = useState(false);

  return (
    <main id="main" className="min-h-screen bg-[#F7F6F2] px-4 py-12 text-[#1A2B2A]">
      <div className="mx-auto max-w-md">
        <Link href="/admin/login" className="inline-flex items-center gap-2 text-sm font-semibold text-[#0B2E2B]">
          <ArrowLeft className="h-4 w-4 text-[#0D4F4B]" aria-hidden />
          Back to Admin login
        </Link>

        <Card className="mt-6 border-[#DCE1DC] bg-white shadow-sm">
          <CardContent className="p-6 sm:p-8">
            <h1 className="text-xl font-bold text-[#0B2E2B]">Choose a new password</h1>
            <p className="mt-1.5 text-sm text-[#526563]">
              After saving, all active sessions will be revoked and a confirmation email will be sent.
            </p>

            <div className="mt-6">
              {done ? (
                <div className="space-y-4 text-sm" role="status">
                  <div className="flex items-center gap-2 font-semibold text-emerald-800">
                    <CheckCircle2 className="h-4 w-4" aria-hidden />
                    Password updated
                  </div>
                  <p className="text-[#425553]">All previous sessions were signed out. Sign in with your new password.</p>
                  <Button asChild className="w-full bg-[#0D4F4B] hover:bg-[#0B2E2B]">
                    <Link href="/admin/login">Sign in</Link>
                  </Button>
                </div>
              ) : (
                <SetPasswordForm
                  cta="Save new password"
                  onSubmit={async ({ password }) => {
                    await api("/api/auth/password/reset", { body: { token, password } });
                    setDone(true);
                  }}
                />
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
