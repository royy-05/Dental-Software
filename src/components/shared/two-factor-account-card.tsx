"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Copy, KeyRound, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api/client";
import { qk, useApiMutation } from "@/lib/api/session";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface TwoFactorAccountCardProps {
  twoFactor: boolean;
  recoveryCodesRemaining: number;
  description: string;
  cardClassName?: string;
  iconClassName?: string;
  primaryButtonClassName?: string;
}

/** Account 2FA card: allows enabling TOTP 2FA when off and regenerating recovery codes when on. */
export function TwoFactorAccountCard({
  twoFactor,
  recoveryCodesRemaining,
  description,
  cardClassName,
  iconClassName = "text-primary",
  primaryButtonClassName,
}: TwoFactorAccountCardProps) {
  const qc = useQueryClient();
  const [setupData, setSetupData] = useState<{ secret: string; otpauthUrl: string; qrSvg: string } | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [newRecoveryCodes, setNewRecoveryCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);

  const regenRecovery = useApiMutation(
    () => api<{ recoveryCodes: string[] }>("/api/auth/2fa/recovery", { method: "POST" }),
    {
      invalidate: [["account"]],
      success: "Generated 10 new single-use recovery codes",
      onSuccess: (res) => setNewRecoveryCodes(res.recoveryCodes),
    },
  );

  const beginSetup = async () => {
    setSetupBusy(true);
    setSetupError(null);
    try {
      const data = await api<{ secret: string; otpauthUrl: string; qrSvg: string }>("/api/auth/2fa/setup", {
        method: "POST",
      });
      setSetupData(data);
      setVerifyCode("");
    } catch (err) {
      setSetupError(errorMessage(err));
    } finally {
      setSetupBusy(false);
    }
  };

  const confirmSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = verifyCode.trim();
    if (!/^\d{6}$/.test(clean)) {
      setSetupError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    setSetupBusy(true);
    setSetupError(null);
    try {
      const res = await api<{ ok: boolean; recoveryCodes: string[] }>("/api/auth/2fa/confirm", {
        method: "POST",
        body: { code: clean },
      });
      setSetupData(null);
      setVerifyCode("");
      setNewRecoveryCodes(res.recoveryCodes);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["account"] }),
        qc.invalidateQueries({ queryKey: qk.me }),
      ]);
      toast.success("Two-factor authentication enabled");
    } catch (err) {
      setSetupError(errorMessage(err));
    } finally {
      setSetupBusy(false);
    }
  };

  return (
    <Card className={cardClassName}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className={`h-5 w-5 ${iconClassName}`} aria-hidden />
          Two-factor authentication
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between rounded-lg border bg-muted/30 p-3 text-sm">
          <div>
            <p className="font-medium">Authenticator app</p>
            <p className="text-xs text-muted-foreground">
              {twoFactor
                ? `${recoveryCodesRemaining} unused recovery codes remaining`
                : "Not enabled yet"}
            </p>
          </div>
          <Badge variant={twoFactor ? "success" : "warning"}>
            {twoFactor ? "Enabled" : "Not enabled"}
          </Badge>
        </div>

        {!twoFactor && !setupData && (
          <Button
            type="button"
            className={primaryButtonClassName}
            onClick={beginSetup}
            disabled={setupBusy}
          >
            <KeyRound className="mr-2 h-4 w-4" aria-hidden />
            {setupBusy ? "Starting setup..." : "Enable 2FA"}
          </Button>
        )}

        {!twoFactor && setupData && (
          <div className="space-y-4 rounded-lg border bg-muted/20 p-4">
            <p className="text-xs text-muted-foreground">
              Scan this QR code with Google Authenticator, 1Password or Authy, or copy the key manually.
            </p>
            <div className="flex justify-center rounded-lg border bg-white p-3">
              <div
                className="h-36 w-36"
                aria-label="Two-factor setup QR code"
                dangerouslySetInnerHTML={{ __html: setupData.qrSvg }}
              />
            </div>
            <div className="rounded-md border bg-background p-2.5">
              <p className="text-[11px] font-semibold text-muted-foreground">Manual key</p>
              <p className="mt-0.5 break-all font-mono text-xs">{setupData.secret}</p>
            </div>
            {setupError && (
              <p role="alert" className="text-xs text-destructive">
                {setupError}
              </p>
            )}
            <form onSubmit={confirmSetup} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="acct-totp-code">6-digit code from app</Label>
                <Input
                  id="acct-totp-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="123456"
                  className="font-mono tracking-widest"
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  required
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" className={primaryButtonClassName} disabled={setupBusy || verifyCode.length !== 6}>
                  {setupBusy ? "Verifying..." : "Verify & enable 2FA"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setSetupData(null);
                    setVerifyCode("");
                    setSetupError(null);
                  }}
                  disabled={setupBusy}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </div>
        )}

        {setupError && !setupData && (
          <p role="alert" className="text-xs text-destructive">
            {setupError}
          </p>
        )}

        {twoFactor && (
          <Button
            variant="outline"
            onClick={() => regenRecovery.mutate()}
            disabled={regenRecovery.isPending}
          >
            <KeyRound className="mr-2 h-4 w-4" aria-hidden />
            {regenRecovery.isPending ? "Generating..." : "Regenerate 10 recovery codes"}
          </Button>
        )}

        {newRecoveryCodes && (
          <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold">New single-use codes (store safely, shown once)</p>
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  await navigator.clipboard.writeText(newRecoveryCodes.join("\n"));
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
              >
                {copied ? <Check className="mr-1 h-3.5 w-3.5" /> : <Copy className="mr-1 h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 font-mono text-xs">
              {newRecoveryCodes.map((c) => (
                <span key={c} className="rounded bg-background px-2 py-1 text-center">
                  {c}
                </span>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
