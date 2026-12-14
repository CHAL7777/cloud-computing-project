"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/lib/toast";
import { Alert, Button } from "./ui";

const RESEND_COOLDOWN_S = 60;

/**
 * "Check your e-mail" step: Cognito e-mails a 6-digit code at sign-up. Shown after
 * registering, and when someone who never finished that step tries to sign in.
 */
export function VerifyEmailStep({
  email,
  destination,
  onVerified,
  onBack,
  justSent = true,
}: {
  email: string;
  destination?: string | null;
  onVerified: () => Promise<void>;
  onBack: () => void;
  /** False when arriving from sign-in: the old code may have expired, so allow an immediate resend. */
  justSent?: boolean;
}) {
  const { confirm, resendCode } = useAuth();
  const toast = useToast();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(justSent ? RESEND_COOLDOWN_S : 0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) return setError("Enter the 6-digit code from the e-mail.");
    setBusy(true);
    setError(null);
    try {
      await confirm(email, code);
      await onVerified();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not verify the code");
      setBusy(false);
    }
  }

  async function resend() {
    setError(null);
    try {
      await resendCode(email);
      setCooldown(RESEND_COOLDOWN_S);
      toast("A new code is on its way");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not send a new code");
    }
  }

  return (
    <form onSubmit={submit} className="mt-8 space-y-5" noValidate>
      <p className="text-sm leading-relaxed text-slate-600">
        {justSent ? "We sent a 6-digit code to " : "Enter the 6-digit code we e-mailed to "}
        <b className="text-ink">{destination || email}</b>
        {justSent ? ". It can take a minute to arrive — check spam too." : ", or ask for a new one."}
      </p>
      {error && <Alert>{error}</Alert>}
      <label className="block space-y-1.5">
        <span className="text-sm font-semibold text-ink">Verification code</span>
        <input
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          placeholder="••••••"
          aria-invalid={Boolean(error)}
          className="block w-full rounded-xl border-0 bg-white px-4 py-3.5 text-center font-mono text-2xl tracking-[0.5em] text-ink ring-1 ring-black/10 placeholder:text-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-500"
        />
      </label>
      <Button type="submit" variant="accent" className="w-full" loading={busy} disabled={code.length !== 6}>
        {busy ? "Verifying…" : "Verify e-mail"}
      </Button>
      <div className="flex items-center justify-between text-sm">
        <button type="button" onClick={onBack} className="text-slate-500 hover:text-ink">
          ← Use a different e-mail
        </button>
        <button
          type="button"
          onClick={resend}
          disabled={cooldown > 0}
          className="font-semibold text-brand-700 hover:underline disabled:cursor-not-allowed disabled:font-medium disabled:text-slate-400 disabled:no-underline"
        >
          {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
        </button>
      </div>
    </form>
  );
}
