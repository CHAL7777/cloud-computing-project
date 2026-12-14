"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthShell } from "@/components/AuthShell";
import { PasswordInput } from "@/components/PasswordInput";
import { Alert, Button, Field, Input } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/lib/toast";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const meetsPolicy = (password: string) => password.length >= 8 && /[a-z]/.test(password) && /\d/.test(password);

/** Two steps: request a code by e-mail, then choose a new password with it (Amazon Cognito). */
export default function ForgotPasswordPage() {
  const { forgotPassword, resetPassword, login } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [step, setStep] = useState<"request" | "reset">("request");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<{ message: string; unsupported?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  async function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!EMAIL.test(email.trim())) return setError({ message: "Enter a valid e-mail address." });
    setBusy(true);
    setError(null);
    try {
      await forgotPassword(email.trim());
      setStep("reset");
    } catch (err) {
      setError({
        message: err instanceof ApiError ? err.message : "Could not send the code",
        unsupported: err instanceof ApiError && err.code === "not_supported",
      });
    }
    setBusy(false);
  }

  async function reset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) return setError({ message: "Enter the 6-digit code from the e-mail." });
    if (!meetsPolicy(password)) return setError({ message: "Use 8+ characters, including a lowercase letter and a number." });
    setBusy(true);
    setError(null);
    try {
      await resetPassword(email.trim(), code, password);
      const user = await login(email.trim(), password);
      toast("Password changed — you're signed in");
      router.push(user.role === "INSTRUCTOR" ? "/instructor/" : "/dashboard/");
    } catch (err) {
      setError({ message: err instanceof ApiError ? err.message : "Could not reset the password" });
      setBusy(false);
    }
  }

  return (
    <AuthShell
      eyebrow="Account recovery"
      title={step === "request" ? "Forgot your" : "Choose a new"}
      highlight="password?"
      subtitle={
        step === "request"
          ? "Enter the e-mail you signed up with. We'll send a 6-digit code."
          : `If an account exists for ${email.trim()}, a code is on its way (check spam too).`
      }
    >
      {step === "request" ? (
        <form onSubmit={request} className="mt-8 space-y-5" noValidate>
          {error && (
            <Alert tone={error.unsupported ? "info" : "error"}>
              {error.unsupported ? "Password reset works on the AWS deployment (Amazon Cognito). In local development, register a new account instead." : error.message}
            </Alert>
          )}
          <Field label="E-mail">
            <Input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.et" autoFocus />
          </Field>
          <Button type="submit" className="w-full" loading={busy}>
            Send code
          </Button>
        </form>
      ) : (
        <form onSubmit={reset} className="mt-8 space-y-5" noValidate>
          {error && <Alert>{error.message}</Alert>}
          <Field label="Code from the e-mail">
            <Input
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="••••••"
              autoFocus
              className="font-mono tracking-[0.3em]"
            />
          </Field>
          <Field label="New password" hint="8+ characters with a lowercase letter and a number">
            <PasswordInput autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
          </Field>
          <Button type="submit" variant="accent" className="w-full" loading={busy}>
            Change password
          </Button>
          <button type="button" onClick={() => setStep("request")} className="text-sm text-slate-500 hover:text-ink">
            ← Send the code again
          </button>
        </form>
      )}
      <p className="mt-8 border-t border-black/5 pt-6 text-sm text-slate-600">
        Remembered it?{" "}
        <Link href="/login/" className="font-semibold text-brand-700 hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
