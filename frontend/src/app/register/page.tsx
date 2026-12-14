"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { AuthShell } from "@/components/AuthShell";
import { BookIcon, UploadIcon } from "@/components/icons";
import { PasswordInput } from "@/components/PasswordInput";
import { VerifyEmailStep } from "@/components/VerifyEmailStep";
import { Alert, Button, Field, Input } from "@/components/ui";
import { ApiError, type Role, type User } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/lib/toast";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Mirrors the Cognito password policy (infra/terraform/cognito.tf). */
function meetsPolicy(password: string): boolean {
  return password.length >= 8 && /[a-z]/.test(password) && /\d/.test(password);
}

const roles = [
  { value: "STUDENT" as const, label: "Learn", body: "Take courses on any connection", Icon: BookIcon },
  { value: "INSTRUCTOR" as const, label: "Teach", body: "Upload lectures and get paid", Icon: UploadIcon },
];

function RegisterForm() {
  const { register, login } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const params = useSearchParams();
  const initialRole = params.get("role") === "INSTRUCTOR" ? "INSTRUCTOR" : "STUDENT";
  const next = params.get("next");
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : null;
  const [role, setRole] = useState<Role>(initialRole);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ fullName?: string; email?: string; password?: string }>({});
  const [busy, setBusy] = useState(false);
  // Set when Cognito e-mailed a verification code; the form is replaced by the code step.
  const [pending, setPending] = useState<{ email: string; destination?: string | null } | null>(null);

  function finish(user: User) {
    toast(`Welcome to EduStream, ${user.fullName.split(" ")[0]}!`);
    router.push(user.role === "INSTRUCTOR" ? "/instructor/" : (safeNext ?? "/courses/"));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const fullName = String(form.get("fullName")).trim();
    const email = String(form.get("email")).trim();
    const errors = {
      fullName: fullName.length >= 2 ? undefined : "Enter your name (at least 2 characters).",
      email: EMAIL.test(email) ? undefined : "Enter a valid e-mail address.",
      password: !meetsPolicy(password) ? "Use 8+ characters, including a lowercase letter and a number." : undefined,
    };
    setFieldErrors(errors);
    if (errors.fullName || errors.email || errors.password) return;
    setBusy(true);
    setError(null);
    try {
      const outcome = await register(fullName, email, password, role);
      if (outcome.confirmationRequired) {
        setPending({ email, destination: outcome.destination });
        setBusy(false);
        return;
      }
      finish(outcome.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Registration failed");
      setBusy(false);
    }
  }

  const strength = password.length === 0 ? 0 : !meetsPolicy(password) ? 1 : password.length < 12 ? 2 : 3;

  if (pending) {
    return (
      <AuthShell eyebrow="Almost there" title="Check your" highlight="e-mail">
        <VerifyEmailStep
          email={pending.email}
          destination={pending.destination}
          onBack={() => setPending(null)}
          onVerified={async () => finish(await login(pending.email, password))}
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell eyebrow="Join free" title="Create your" highlight="account" subtitle="Free to join. Pay only for the courses you choose.">
      <form onSubmit={onSubmit} className="mt-8 space-y-5" noValidate>
        {error && <Alert>{error}</Alert>}
        <fieldset>
          <legend className="text-sm font-semibold text-ink">I want to</legend>
          <div className="mt-2 grid grid-cols-2 gap-3">
            {roles.map((option) => {
              const active = role === option.value;
              return (
                <label
                  key={option.value}
                  className={`relative flex cursor-pointer flex-col gap-2 rounded-2xl p-4 transition has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-500 ${
                    active ? "bg-brand-50 ring-2 ring-brand-500" : "bg-white ring-1 ring-black/10 hover:ring-black/20"
                  }`}
                >
                  <input
                    type="radio"
                    name="role"
                    value={option.value}
                    checked={active}
                    onChange={() => setRole(option.value)}
                    className="sr-only"
                  />
                  <span className={`grid size-9 place-items-center rounded-xl ${active ? "bg-brand-600 text-white" : "bg-surface text-slate-500"}`}>
                    <option.Icon className="size-[18px]" />
                  </span>
                  <span>
                    <span className="block text-sm font-bold text-ink">{option.label}</span>
                    <span className="block text-xs leading-snug text-slate-500">{option.body}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <Field label="Full name" error={fieldErrors.fullName}>
          <Input name="fullName" autoComplete="name" required minLength={2} maxLength={120} placeholder="Abebe Kebede" aria-invalid={Boolean(fieldErrors.fullName)} />
        </Field>
        <Field label="E-mail" error={fieldErrors.email}>
          <Input name="email" type="email" autoComplete="email" required placeholder="you@example.et" aria-invalid={Boolean(fieldErrors.email)} />
        </Field>
        <Field
          label="Password"
          error={fieldErrors.password}
          hint={
            <span className="flex items-center gap-2">
              <span aria-hidden className="flex gap-1">
                {[1, 2, 3].map((level) => (
                  <span key={level} className={`h-1 w-6 rounded-full ${strength >= level ? "bg-brand-500" : "bg-brand-100"}`} />
                ))}
              </span>
              {["8+ characters with a lowercase letter and a number", "Needs 8+ characters, a lowercase letter and a number", "Good — longer is stronger", "Strong password"][strength]}
            </span>
          }
        >
          <PasswordInput
            name="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={Boolean(fieldErrors.password)}
          />
        </Field>
        <Button type="submit" className="w-full" loading={busy}>
          {busy ? "Creating account…" : role === "INSTRUCTOR" ? "Create instructor account" : "Create account"}
        </Button>
      </form>
      <p className="mt-8 border-t border-black/5 pt-6 text-sm text-slate-600">
        Already registered?{" "}
        <Link href={safeNext ? `/login/?next=${encodeURIComponent(safeNext)}` : "/login/"} className="font-semibold text-brand-700 hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}

export default function RegisterPage() {
  return (
    <Suspense>
      <RegisterForm />
    </Suspense>
  );
}
