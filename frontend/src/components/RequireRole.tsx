"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import type { Role } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Alert, Spinner } from "./ui";

/** Client-side guard for page UX only. Real enforcement happens in the API on every request. */
export function RequireRole({ role, children }: { role?: Role; children: ReactNode }) {
  const { ready, user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (ready && !user) router.replace(`/login/?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  }, [ready, user, router]);

  if (!ready || !user) return <Spinner label="Checking your session" />;
  if (role && user.role !== role) return <Alert>This page is for {role.toLowerCase()}s.</Alert>;
  return <>{children}</>;
}
