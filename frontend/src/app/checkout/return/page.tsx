"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { GlossyTile } from "@/components/GlossyTile";
import { CheckIcon, CloseIcon, ShieldIcon } from "@/components/icons";
import { RequireRole } from "@/components/RequireRole";
import { Alert, Breadcrumbs, Button, ButtonLink, Card, Eyebrow, PageBand, Skeleton } from "@/components/ui";
import { api, ApiError, type Payment } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const MAX_ATTEMPTS = 10;

/**
 * The gateway redirects here after checkout. Arriving on this page proves nothing:
 * we ask OUR backend to verify the transaction with the gateway, server to server.
 */
function ReturnStatus() {
  const txRef = useSearchParams().get("tx_ref") ?? "";
  const { token } = useAuth();
  const [payment, setPayment] = useState<Payment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gaveUp, setGaveUp] = useState(false);
  const attempts = useRef(0);
  const timer = useRef<number | undefined>(undefined);

  const verify = useCallback(async () => {
    try {
      const result = await api<Payment>(`/payments/${encodeURIComponent(txRef)}/verify`, { method: "POST", token });
      setPayment(result);
      setError(null);
      if (result.status === "PENDING") {
        if (++attempts.current < MAX_ATTEMPTS) timer.current = window.setTimeout(verify, 3000);
        else setGaveUp(true);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not verify the payment");
    }
  }, [txRef, token]);

  useEffect(() => {
    if (txRef) verify();
    return () => window.clearTimeout(timer.current);
  }, [txRef, verify]);

  function retry() {
    attempts.current = 0;
    setGaveUp(false);
    setError(null);
    verify();
  }

  if (!txRef) return <Alert>Missing transaction reference. If you were charged, your access unlocks automatically once the gateway confirms.</Alert>;

  const status = payment?.status;
  const steps = [
    { label: "Checkout", state: "done" as const },
    { label: "Verified with gateway", state: status === "SUCCESS" ? "done" : status === "FAILED" ? "failed" : "active" },
    { label: "Access unlocked", state: status === "SUCCESS" ? "done" : "todo" },
  ];

  const view = {
    SUCCESS: { tone: "violet", shape: "lock", title: "Payment", accent: "confirmed." },
    PENDING: { tone: "indigo", shape: "cloud", title: "Waiting for", accent: "confirmation." },
    FAILED: { tone: "rose", shape: "stack", title: "Payment not", accent: "completed." },
  } as const;
  const current = payment ? view[payment.status] : null;

  return (
    <Card className="mx-auto max-w-lg p-8 text-center sm:p-10">
      {current ? (
        <GlossyTile tone={current.tone} shape={current.shape} className="mx-auto size-20" />
      ) : (
        <Skeleton className="mx-auto size-20 rounded-2xl" />
      )}
      <h1 className="mt-6 text-2xl font-bold tracking-tight sm:text-3xl">
        {current ? (
          <>
            {current.title} <span className="text-brand-500">{current.accent}</span>
          </>
        ) : (
          <>
            Confirming your <span className="text-brand-500">payment…</span>
          </>
        )}
      </h1>

      <ol className="mx-auto mt-8 max-w-sm space-y-3 text-left" aria-label="Payment steps">
        {steps.map((step) => (
          <li key={step.label} className="flex items-center gap-3 text-sm">
            <span
              aria-hidden
              className={`grid size-6 shrink-0 place-items-center rounded-full ${
                step.state === "done"
                  ? "bg-brand-600 text-white"
                  : step.state === "failed"
                    ? "bg-red-600 text-white"
                    : step.state === "active"
                      ? "animate-spin border-2 border-brand-500 border-r-transparent"
                      : "border-2 border-slate-200"
              }`}
            >
              {step.state === "done" && <CheckIcon className="size-3.5" strokeWidth={2.5} />}
              {step.state === "failed" && <CloseIcon className="size-3.5" strokeWidth={2.5} />}
            </span>
            <span className={step.state === "todo" ? "text-slate-400" : "font-medium text-ink"}>{step.label}</span>
            <span className="sr-only">: {step.state}</span>
          </li>
        ))}
      </ol>

      <div className="mt-8 space-y-4">
        {error && (
          <Alert
            action={
              <button onClick={retry} className="font-semibold underline">
                Retry
              </button>
            }
          >
            {error}
          </Alert>
        )}
        {payment?.status === "SUCCESS" && (
          <>
            <p className="text-sm text-slate-600">
              {payment.amount.toLocaleString("en-US")} {payment.currency} · {payment.courseTitle}
            </p>
            <ButtonLink href={`/course/?id=${payment.courseId}`} variant="accent" className="w-full">
              Start learning
            </ButtonLink>
          </>
        )}
        {payment?.status === "PENDING" && !gaveUp && (
          <p className="text-sm text-slate-600">The gateway hasn&apos;t confirmed yet. This page checks again automatically — no need to pay twice.</p>
        )}
        {payment?.status === "PENDING" && gaveUp && (
          <>
            <p className="text-sm text-slate-600">Still waiting on the gateway. Your access unlocks automatically once it confirms.</p>
            <Button variant="secondary" className="w-full" onClick={retry}>
              Check again
            </Button>
          </>
        )}
        {payment?.status === "FAILED" && (
          <>
            <p className="text-sm text-slate-600">{payment.failureReason ?? "The payment was cancelled or declined. You were not charged."}</p>
            <ButtonLink href={`/course/?id=${payment.courseId}`} variant="secondary" className="w-full">
              Back to course
            </ButtonLink>
          </>
        )}
      </div>

      <p className="mt-8 border-t border-black/5 pt-5 text-xs leading-relaxed text-slate-400">
        <ShieldIcon className="mr-1 inline size-3.5 align-[-3px]" />
        Verified server-to-server · ref <span className="break-all font-mono">{txRef}</span>
      </p>
    </Card>
  );
}

export default function CheckoutReturnPage() {
  return (
    <>
      <PageBand>
        <div className="space-y-4">
          <Breadcrumbs dark items={[{ label: "Courses", href: "/courses/" }, { label: "Payment" }]} />
          <Eyebrow dark>Secure checkout</Eyebrow>
          <p className="max-w-xl text-sm text-white/70 sm:text-base">
            Arriving here proves nothing on its own: we confirm every payment directly with Chapa before a course unlocks.
          </p>
        </div>
      </PageBand>
      <RequireRole>
      <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-lg rounded-3xl" />}>
        <ReturnStatus />
      </Suspense>
      </RequireRole>
    </>
  );
}
