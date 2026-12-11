"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, MailCheck } from "lucide-react";
import { api, errorMessage } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function ClinicForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/password/forgot", { body: { email } });
      setSent(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main id="main" className="min-h-screen bg-[#F7F6F2] px-4 py-12 text-[#1A2B2A]">
      <div className="mx-auto max-w-md">
        <Link href="/clinic/login" className="inline-flex items-center gap-2 text-sm font-semibold text-[#0B2E2B]">
          <ArrowLeft className="h-4 w-4 text-[#0D4F4B]" aria-hidden />
          Back to Clinic login
        </Link>

        <Card className="mt-6 border-[#DCE1DC] bg-white shadow-sm">
          <CardContent className="p-6 sm:p-8">
            <h1 className="text-xl font-bold text-[#0B2E2B]">Reset your clinic password</h1>
            <p className="mt-1.5 text-sm text-[#526563]">
              Enter your clinic login email to receive a single-use reset link valid for 1 hour.
            </p>

            {sent ? (
              <div role="status" className="mt-6 space-y-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
                <div className="flex items-center gap-2 font-semibold">
                  <MailCheck className="h-4 w-4" aria-hidden />
                  Reset request submitted
                </div>
                <p>If an active account matches <strong>{email}</strong>, a reset link has been queued for delivery.</p>
                <Button asChild variant="outline" className="w-full">
                  <Link href="/clinic/login">Return to Clinic login</Link>
                </Button>
              </div>
            ) : (
              <form onSubmit={submit} className="mt-6 space-y-4">
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                <div className="space-y-1.5">
                  <Label htmlFor="cfp-email">Clinic email</Label>
                  <Input id="cfp-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
                <Button type="submit" className="w-full bg-[#0D4F4B] hover:bg-[#0B2E2B]" disabled={!email || busy}>
                  {busy ? "Sending..." : "Send reset link"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
