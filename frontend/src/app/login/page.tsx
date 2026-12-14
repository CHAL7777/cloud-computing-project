"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { AuthShell } from "@/components/AuthShell";
import { PasswordInput } from "@/components/PasswordInput";
import { VerifyEmailStep } from "@/components/VerifyEmailStep";
import { Alert, Button, Field, Input } from "@/components/ui";
import { ApiError, type User } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function LoginForm() {
  const { login, user, ready } = useAuth();
  const router = useRouter();
  const next = useSearchParams().get("next");
  // Only allow same-site relative redirects (no open redirect to other domains).
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : null;
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [busy, setBusy] = useState(false);
  // The account exists but its e-mail was never verified: show the code step instead.
  const [unverified, setUnverified] = useState<{ email: string; password: string } | null>(null);

  function go(user: User) {
    router.push(safeNext ?? (user.role === "INSTRUCTOR" ? "/instructor/" : "/dashboard/"));
  }

  // Already signed in (e.g. opened /login from a bookmark): go straight on.
  useEffect(() => {
    if (ready && user && !busy) router.replace(safeNext ?? (user.role === "INSTRUCTOR" ? "/instructor/" : "/dashboard/"));
  }, [ready, user, busy, safeNext, router]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    const errors = {
      email: EMAIL.test(email) ? undefined : "Enter a valid e-mail address.",
      password: password ? undefined : "Enter your password.",
    };
    setFieldErrors(errors);
    if (errors.email || errors.password) return;
    setBusy(true);
    setError(null);
    try {
      go(await login(email, password));
    } catch (err) {
      if (err instanceof ApiError && err.code === "email_not_confirmed") {
        setUnverified({ email, password });
      } else {
        setError(err instanceof ApiError ? err.message : "Sign-in failed");
      }
      setBusy(false);
    }
  }

  if (unverified) {
    return (
      <AuthShell eyebrow="One more step" title="Verify your" highlight="e-mail">
        <VerifyEmailStep
          email={unverified.email}
          justSent={false}
          onBack={() => setUnverified(null)}
          onVerified={async () => go(await login(unverified.email, unverified.password))}
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      eyebrow="Welcome back"
      title="Sign in to"
      highlight="EduStream"
      subtitle={safeNext ? "Sign in to continue where you were going." : "Good to see you again."}
    >
      <form onSubmit={onSubmit} className="mt-8 space-y-5" noValidate>
        {error && <Alert>{error}</Alert>}
        <Field label="E-mail" error={fieldErrors.email}>
          <Input name="email" type="email" autoComplete="email" required placeholder="you@example.et" aria-invalid={Boolean(fieldErrors.email)} />
        </Field>
        <Field
          label="Password"
          error={fieldErrors.password}
          aside={
            <Link href="/forgot-password/" className="font-semibold text-brand-700 hover:underline">
              Forgot password?
            </Link>
          }
        >
          <PasswordInput name="password" autoComplete="current-password" required aria-invalid={Boolean(fieldErrors.password)} />
        </Field>
        <Button type="submit" className="w-full" loading={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      <p className="mt-8 border-t border-black/5 pt-6 text-sm text-slate-600">
        New to EduStream?{" "}
        <Link href={safeNext ? `/register/?next=${encodeURIComponent(safeNext)}` : "/register/"} className="font-semibold text-brand-700 hover:underline">
          Create a free account
        </Link>
      </p>
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
