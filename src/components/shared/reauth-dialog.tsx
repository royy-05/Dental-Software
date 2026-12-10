"use client";

import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { api, errorMessage } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Resolver = (ok: boolean) => void;
let listener: ((resolve: Resolver) => void) | null = null;

/**
 * Opens the re-authentication dialog mounted inside AdminShell and resolves true if the user verified
 * their password or a fresh TOTP code within the 10-minute window.
 */
export function promptReauth(): Promise<boolean> {
  if (!listener) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    listener?.(resolve);
  });
}

export function ReauthHost() {
  const [resolver, setResolver] = useState<Resolver | null>(null);
  const [mode, setMode] = useState<"password" | "code">("password");
  const [secret, setSecret] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listener = (resolve) => {
      setMode("password");
      setSecret("");
      setErr(null);
      setResolver(() => resolve);
    };
    return () => {
      listener = null;
    };
  }, []);

  const close = (ok: boolean) => {
    const fn = resolver;
    setResolver(null);
    setSecret("");
    setErr(null);
    fn?.(ok);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secret.trim()) {
      setErr(mode === "password" ? "Enter your password." : "Enter your 6-digit code.");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await api("/api/auth/reauth", {
        method: "POST",
        body: mode === "password" ? { password: secret } : { code: secret.trim() },
      });
      close(true);
    } catch (error) {
      setErr(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={Boolean(resolver)} onOpenChange={(open) => !open && close(false)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" aria-hidden />
            Confirm your identity
          </DialogTitle>
          <DialogDescription>
            This sensitive action requires a fresh password or 2FA verification (valid for 10 minutes).
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="flex gap-2 rounded-md border bg-muted/40 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("password");
                setSecret("");
                setErr(null);
              }}
              className={`flex-1 rounded px-3 py-1.5 text-xs font-medium ${mode === "password" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
            >
              Password
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("code");
                setSecret("");
                setErr(null);
              }}
              className={`flex-1 rounded px-3 py-1.5 text-xs font-medium ${mode === "code" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
            >
              Authenticator code
            </button>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reauth-secret">{mode === "password" ? "Current password" : "6-digit authenticator code"}</Label>
            <Input
              id="reauth-secret"
              type={mode === "password" ? "password" : "text"}
              inputMode={mode === "code" ? "numeric" : undefined}
              autoComplete={mode === "password" ? "current-password" : "one-time-code"}
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder={mode === "password" ? "Enter current password" : "000000"}
              autoFocus
            />
            {err && <p className="text-xs text-destructive">{err}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => close(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Verifying..." : "Verify & continue"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
