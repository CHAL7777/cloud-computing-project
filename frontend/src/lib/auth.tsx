"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, ApiError, type RegisterResult, type Role, type Session, type User } from "./api";

// Development trade-off: tokens live in localStorage, readable by any script on the page,
// so an XSS bug would expose them. Mitigations: short-lived access tokens (60 min), a
// refresh token that /auth/logout revokes in Cognito, and a strict no-third-party-script
// policy. Moving to httpOnly cookies needs the API and site on one domain (CloudFront).
const STORAGE_KEY = "edustream.session";
/** Renew the access token this long before it expires. */
const REFRESH_MARGIN_MS = 2 * 60_000;

interface StoredSession {
  token: string;
  user: User;
  expiresAt: number;
  refreshToken?: string;
}

export type RegisterOutcome = { confirmationRequired: false; user: User } | { confirmationRequired: true; destination?: string | null };

interface AuthState {
  ready: boolean;
  token: string | null;
  user: User | null;
  login: (email: string, password: string) => Promise<User>;
  register: (fullName: string, email: string, password: string, role: Role) => Promise<RegisterOutcome>;
  confirm: (email: string, code: string) => Promise<void>;
  resendCode: (email: string) => Promise<void>;
  forgotPassword: (email: string) => Promise<void>;
  resetPassword: (email: string, code: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

function readStored(): StoredSession | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw) as StoredSession;
    // An expired access token is still useful if it can be refreshed.
    return stored.expiresAt > Date.now() + 30_000 || stored.refreshToken ? stored : null;
  } catch {
    return null;
  }
}

function writeStored(session: StoredSession | null) {
  try {
    if (session) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* private mode: the session lasts for this tab only */
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<StoredSession | null>(null);
  const [ready, setReady] = useState(false);
  const refreshing = useRef<Promise<void> | null>(null);

  const persist = useCallback((next: StoredSession | null) => {
    writeStored(next);
    setSession(next);
  }, []);

  const save = useCallback(
    (result: Session, keepRefreshToken?: string) => {
      persist({
        token: result.accessToken,
        user: result.user,
        expiresAt: Date.now() + result.expiresIn * 1000,
        refreshToken: result.refreshToken ?? keepRefreshToken,
      });
      return result.user;
    },
    [persist],
  );

  /** Swap the refresh token for a new access token; one request at a time. */
  const refresh = useCallback(
    (current: StoredSession) => {
      if (!current.refreshToken) return Promise.resolve();
      refreshing.current ??= api<Session>("/auth/refresh", { method: "POST", body: { refreshToken: current.refreshToken } })
        .then((result) => void save(result, current.refreshToken))
        .catch((err) => {
          // Only a rejected refresh token ends the session. Offline, throttled or a server
          // outage: keep it and try again on the next wake-up or timer.
          if (err instanceof ApiError && [400, 401, 403, 404, 422].includes(err.status)) persist(null);
        })
        .finally(() => {
          refreshing.current = null;
        });
      return refreshing.current;
    },
    [save, persist],
  );

  // Restore the session on load, renewing it first if it is (nearly) expired.
  useEffect(() => {
    const stored = readStored();
    if (stored?.refreshToken && stored.expiresAt - Date.now() < REFRESH_MARGIN_MS) {
      setSession(stored);
      refresh(stored).finally(() => setReady(true));
    } else {
      setSession(stored);
      setReady(true);
    }
  }, [refresh]);

  // Renew shortly before expiry, and whenever the tab wakes up (timers sleep on phones).
  useEffect(() => {
    if (!session?.refreshToken) return;
    const due = () => session.expiresAt - Date.now() < REFRESH_MARGIN_MS && refresh(session);
    const timer = window.setTimeout(due, Math.max(0, session.expiresAt - Date.now() - REFRESH_MARGIN_MS));
    const onWake = () => document.visibilityState === "visible" && due();
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
    };
  }, [session, refresh]);

  // Signing in or out in one tab applies to all tabs.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => event.key === STORAGE_KEY && setSession(readStored());
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => save(await api<Session>("/auth/login", { method: "POST", body: { email, password } })),
    [save],
  );

  const register = useCallback(
    async (fullName: string, email: string, password: string, role: Role): Promise<RegisterOutcome> => {
      const result = await api<RegisterResult>("/auth/register", { method: "POST", body: { fullName, email, password, role } });
      if (result.confirmationRequired) return { confirmationRequired: true, destination: result.codeDeliveryDestination };
      return { confirmationRequired: false, user: await login(email, password) };
    },
    [login],
  );

  const confirm = useCallback(async (email: string, code: string) => {
    await api("/auth/confirm", { method: "POST", body: { email, code } });
  }, []);

  const resendCode = useCallback(async (email: string) => {
    await api("/auth/resend-code", { method: "POST", body: { email } });
  }, []);

  const forgotPassword = useCallback(async (email: string) => {
    await api("/auth/forgot-password", { method: "POST", body: { email } });
  }, []);

  const resetPassword = useCallback(async (email: string, code: string, password: string) => {
    await api("/auth/reset-password", { method: "POST", body: { email, code, password } });
  }, []);

  const logout = useCallback(() => {
    const refreshToken = session?.refreshToken;
    persist(null);
    // Revoke the refresh token in Cognito so a copied token stops working too.
    if (refreshToken) api("/auth/logout", { method: "POST", body: { refreshToken } }).catch(() => {});
  }, [session, persist]);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      token: session?.token ?? null,
      user: session?.user ?? null,
      login,
      register,
      confirm,
      resendCode,
      forgotPassword,
      resetPassword,
      logout,
    }),
    [ready, session, login, register, confirm, resendCode, forgotPassword, resetPassword, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside <AuthProvider>");
  return context;
}
