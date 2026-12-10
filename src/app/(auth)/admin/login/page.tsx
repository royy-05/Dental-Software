"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Copy, KeyRound, Lock, ShieldCheck } from "lucide-react";
import { api, errorMessage } from "@/lib/api/client";
import type { Me } from "@/lib/api/session";
import { qk } from "@/lib/api/session";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function AdminLoginContent() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();

  const nextUrl = params.get("next")?.startsWith("/admin") ? params.get("next")! : "/admin";
  const reason = params.get("reason");
  const wantsSetup = params.get("setup") === "2fa";

  const [step, setStep] = useState<"credentials" | "totp" | "setup_2fa" | "recovery_codes">("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [setupData, setSetupData] = useState<{ secret: string; otpauthUrl: string; qrSvg: string } | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [savedConfirmed, setSavedConfirmed] = useState(false);
  const [copied, setCopied] = useState(false);

  const beginTwoFactorSetup = async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ secret: string; otpauthUrl: string; qrSvg: string }>("/api/auth/2fa/setup", { method: "POST" });
      setSetupData(data);
      setStep("setup_2fa");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!wantsSetup) return;
    api<Me>("/api/me")
      .then((me) => {
        if (me.needsTwoFactorSetup) {
          void beginTwoFactorSetup();
        } else if (me.platformRole) {
          router.replace(nextUrl);
        }
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsSetup]);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await signIn("credentials", {
        email: email.trim().toLowerCase(),
        password,
        code: step === "totp" ? code.trim() : undefined,
        redirect: false,
      });

      if (res?.error) {
        if (res.code === "2fa_required") {
          setStep("totp");
          setError(null);
        } else if (res.code === "2fa_invalid") {
          setError("The verification or recovery code is invalid.");
        } else if (res.code === "locked") {
          setError("This account is temporarily locked after repeated sign-in attempts. Wait 15 minutes or ask an administrator to unlock it.");
        } else if (res.code === "rate_limited") {
          setError("Too many attempts. Please wait a few minutes and try again.");
        } else {
          setError("Invalid email or password.");
        }
        return;
      }

      const me = await api<Me>("/api/me");
      await qc.invalidateQueries({ queryKey: qk.me });

      if (me.needsTwoFactorSetup) {
        await beginTwoFactorSetup();
        return;
      }

      router.push(nextUrl);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(verifyCode.trim())) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ ok: boolean; recoveryCodes: string[] }>("/api/auth/2fa/confirm", {
        method: "POST",
        body: { code: verifyCode.trim() },
      });
      await qc.invalidateQueries({ queryKey: qk.me });
      setRecoveryCodes(res.recoveryCodes);
      setStep("recovery_codes");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const copyCodes = async () => {
    await navigator.clipboard.writeText(recoveryCodes.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-[#F7F6F2] px-4 py-12 text-[#1A2B2A]">
      <div className="mx-auto max-w-md">
        <div className="flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-[#0B2E2B]">
            <ArrowLeft className="h-4 w-4 text-[#0D4F4B]" aria-hidden />
            Kivi Health
          </Link>
          <span className="font-mono text-xs text-[#526563]">Platform Operations</span>
        </div>

        <Card className="mt-6 border-[#DCE1DC] bg-white shadow-sm">
          <CardContent className="p-6 sm:p-8">
            {(step === "credentials" || step === "totp") && (
              <>
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0B2E2B] text-white">
                    <ShieldCheck className="h-5 w-5" aria-hidden />
                  </div>
                  <div>
                    <h1 className="text-xl font-bold text-[#0B2E2B]">
                      {step === "totp" ? "Two-factor verification" : "Admin Portal sign in"}
                    </h1>
                    <p className="text-xs text-[#526563]">
                      {step === "totp"
                        ? "Enter a 6-digit authenticator code or an 8-character recovery code."
                        : "Super Admin, Support Agent and Billing Admin sign in"}
                    </p>
                  </div>
                </div>

                {reason === "expired" && (
                  <div role="status" className="mt-5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                    Your session expired due to inactivity. Sign in again to continue.
                  </div>
                )}

                {error && (
                  <div role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-900">
                    {error}
                  </div>
                )}

                <form onSubmit={handleSignIn} className="mt-6 space-y-4">
                  {step === "credentials" ? (
                    <>
                      <div className="space-y-1.5">
                        <Label htmlFor="admin-email">Email address</Label>
                        <Input
                          id="admin-email"
                          type="email"
                          autoComplete="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="admin@clinic-platform.example"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="admin-password">Password</Label>
                          <Link href="/admin/forgot-password" className="text-xs font-medium text-[#0D4F4B] hover:underline">
                            Forgot password?
                          </Link>
                        </div>
                        <Input
                          id="admin-password"
                          type="password"
                          autoComplete="current-password"
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                        />
                      </div>
                    </>
                  ) : (
                    <div className="space-y-2">
                      <Label htmlFor="admin-totp">Authenticator or recovery code</Label>
                      <Input
                        id="admin-totp"
                        type="text"
                        autoComplete="one-time-code"
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        placeholder="000000 or XXXX-XXXX"
                        className="font-mono text-base tracking-wider"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setStep("credentials");
                          setCode("");
                          setError(null);
                        }}
                        className="text-xs font-medium text-[#526563] hover:text-[#0B2E2B]"
                      >
                        Use a different account
                      </button>
                    </div>
                  )}

                  <Button type="submit" className="w-full bg-[#0D4F4B] hover:bg-[#0B2E2B]" disabled={busy}>
                    {busy ? "Signing in..." : step === "totp" ? "Verify & continue" : "Sign in"}
                  </Button>
                </form>
              </>
            )}

            {step === "setup_2fa" && setupData && (
              <>
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0D4F4B] text-white">
                    <KeyRound className="h-5 w-5" aria-hidden />
                  </div>
                  <div>
                    <h1 className="text-xl font-bold text-[#0B2E2B]">Set up two-factor authentication</h1>
                    <p className="text-xs text-[#526563]">Mandatory for all platform team accounts</p>
                  </div>
                </div>

                <p className="mt-4 text-sm text-[#425553]">
                  Scan this QR code with Google Authenticator, 1Password or Authy, or enter the secret key manually.
                </p>

                <div className="mt-5 flex justify-center rounded-xl border border-[#DCE1DC] bg-[#FAF9F6] p-4">
                  <div
                    className="h-44 w-44"
                    aria-label="Two-factor setup QR code"
                    dangerouslySetInnerHTML={{ __html: setupData.qrSvg }}
                  />
                </div>

                <div className="mt-4 rounded-lg border border-[#DCE1DC] bg-[#F7F6F2] p-3">
                  <p className="text-xs font-semibold text-[#526563]">Manual key</p>
                  <p className="mt-1 break-all font-mono text-xs font-medium text-[#0B2E2B]">{setupData.secret}</p>
                </div>

                {error && (
                  <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
                    {error}
                  </div>
                )}

                <form onSubmit={handleConfirmSetup} className="mt-5 space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="verify-totp">Enter 6-digit code to confirm</Label>
                    <Input
                      id="verify-totp"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={verifyCode}
                      onChange={(e) => setVerifyCode(e.target.value)}
                      placeholder="123456"
                      className="font-mono text-base tracking-widest"
                      maxLength={6}
                      required
                    />
                  </div>
                  <Button type="submit" className="w-full bg-[#0D4F4B] hover:bg-[#0B2E2B]" disabled={busy}>
                    {busy ? "Verifying..." : "Verify & generate recovery codes"}
                  </Button>
                </form>
              </>
            )}

            {step === "recovery_codes" && (
              <>
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-700 text-white">
                    <Lock className="h-5 w-5" aria-hidden />
                  </div>
                  <div>
                    <h1 className="text-xl font-bold text-[#0B2E2B]">Save your recovery codes</h1>
                    <p className="text-xs text-[#526563]">Each single-use code works once if you lose your authenticator.</p>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-2 rounded-xl border border-[#DCE1DC] bg-[#F7F6F2] p-4 font-mono text-sm text-[#0B2E2B]">
                  {recoveryCodes.map((c) => (
                    <div key={c} className="rounded bg-white px-2.5 py-1.5 text-center font-semibold shadow-sm">
                      {c}
                    </div>
                  ))}
                </div>

                <Button type="button" variant="outline" size="sm" className="mt-3 w-full" onClick={copyCodes}>
                  {copied ? <Check className="mr-1.5 h-4 w-4 text-emerald-700" /> : <Copy className="mr-1.5 h-4 w-4" />}
                  {copied ? "Copied all 10 codes" : "Copy recovery codes"}
                </Button>

                <label className="mt-5 flex cursor-pointer items-start gap-2.5 text-sm text-[#314543]">
                  <Checkbox checked={savedConfirmed} onCheckedChange={(v) => setSavedConfirmed(Boolean(v))} />
                  <span>I have stored these 10 single-use recovery codes in a safe place. They will not be shown again.</span>
                </label>

                <Button
                  type="button"
                  className="mt-5 w-full bg-[#0D4F4B] hover:bg-[#0B2E2B]"
                  disabled={!savedConfirmed}
                  onClick={() => {
                    router.push(nextUrl);
                    router.refresh();
                  }}
                >
                  Continue to Admin Portal
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F7F6F2] text-sm text-[#526563]">
          Loading sign-in portal...
        </div>
      }
    >
      <AdminLoginContent />
    </Suspense>
  );
}
