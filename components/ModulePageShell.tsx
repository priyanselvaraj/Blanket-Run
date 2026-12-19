"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, X } from "lucide-react";
import { ClientConflictError, fetchAppState } from "@/lib/api-client";
import {
  buildCognitoHostedUiUrl,
  createDemoSession,
  fetchCurrentSessionFromServer,
  isCognitoEnabled,
  logoutSession,
  parseCognitoCallbackHash,
  readAuthSession,
  switchDemoRoleOnServer,
  type AuthSession,
  type UserRole,
} from "@/lib/auth";
import type { AppStateSnapshot } from "@/lib/types";
import { CognitoSignInModal } from "./CognitoSignInModal";
import { PlatformShell } from "./PlatformShell";

export interface ModuleBanner {
  type: "conflict" | "success" | "error";
  title: string;
  message: string;
}

export interface ModuleRenderContext {
  state: AppStateSnapshot;
  setState: (next: AppStateSnapshot) => void;
  session: AuthSession;
  refresh: () => Promise<void>;
  notify: (banner: ModuleBanner) => void;
  handleError: (err: unknown) => void;
  switchToRole: (role: UserRole) => Promise<void>;
}

interface ModulePageShellProps {
  initialState: AppStateSnapshot;
  initialAwsError?: string | null;
  title: string;
  subtitle: string;
  children: (ctx: ModuleRenderContext) => React.ReactNode;
}

export function ModulePageShell({
  initialState,
  initialAwsError = null,
  title,
  subtitle,
  children,
}: ModulePageShellProps) {
  const [state, setState] = useState<AppStateSnapshot>(initialState);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<ModuleBanner | null>(
    initialAwsError
      ? {
          type: "error",
          title: "AWS Configuration Error",
          message: initialAwsError,
        }
      : null
  );
  const [session, setSession] = useState<AuthSession>(() =>
    createDemoSession("volunteer")
  );
  const [cognitoModalOpen, setCognitoModalOpen] = useState(false);
  const cognitoEnabled = isCognitoEnabled();

  useEffect(() => {
    let active = true;
    async function initAuth() {
      const cb = parseCognitoCallbackHash();
      if (cb) {
        if (active) setSession(cb);
        return;
      }
      const serverSession = await fetchCurrentSessionFromServer();
      if (serverSession && active) {
        setSession(serverSession);
        return;
      }
      const stored = readAuthSession();
      if (stored?.token && active) {
        setSession(stored);
        return;
      }
      if (initialState.mode === "mock") {
        try {
          const demo = await switchDemoRoleOnServer("volunteer");
          if (active) setSession(demo);
        } catch {
          // Non-blocking
        }
      }
    }
    initAuth();
    return () => {
      active = false;
    };
  }, [initialState.mode]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const next = await fetchAppState();
      setState(next);
    } catch (err) {
      setNotice({
        type: "error",
        title: "Refresh failed",
        message: err instanceof Error ? err.message : "Could not refresh state.",
      });
    } finally {
      setRefreshing(false);
    }
  }, []);

  const handleError = useCallback((err: unknown) => {
    if (err instanceof ClientConflictError) {
      if (err.state) setState(err.state);
      setNotice({
        type: "conflict",
        title: "Atomic Lock Conflict Blocked",
        message: err.message,
      });
      return;
    }
    setNotice({
      type: "error",
      title: "Action could not be completed",
      message: err instanceof Error ? err.message : "Unexpected error occurred.",
    });
  }, []);

  const switchToRole = async (role: UserRole) => {
    try {
      const next = await switchDemoRoleOnServer(role);
      setSession(next);
      setNotice({
        type: "success",
        title: `Signed in as ${next.actorId}`,
        message: `Verified session switched to ${role.toUpperCase()} role.`,
      });
    } catch (err) {
      handleError(err);
    }
  };

  const handleSignOut = async () => {
    await logoutSession();
    if (state.mode === "mock") {
      try {
        const next = await switchDemoRoleOnServer("volunteer");
        setSession(next);
      } catch {
        setSession(createDemoSession("volunteer"));
      }
    } else {
      setSession(createDemoSession("volunteer"));
    }
    setNotice({
      type: "success",
      title: "Signed out",
      message: "Session cleared.",
    });
  };

  const handleCognitoClick = () => {
    const url = buildCognitoHostedUiUrl();
    if (url) {
      window.location.href = url;
      return;
    }
    setCognitoModalOpen(true);
  };

  return (
    <PlatformShell
      mode={state.mode}
      session={session}
      cognitoEnabled={cognitoEnabled}
      onSwitchDemoRole={switchToRole}
      onSignOut={handleSignOut}
      onCognitoClick={handleCognitoClick}
      headerActions={
        <button
          type="button"
          onClick={refresh}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
          />
          Refresh
        </button>
      }
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-950">
            {title}
          </h1>
          <p className="mt-0.5 text-sm font-medium text-slate-600">
            {subtitle}
          </p>
        </div>
      </div>

      {notice && (
        <div
          role="alert"
          className={`flex items-start justify-between gap-4 rounded-2xl border px-5 py-4 shadow-sm ${
            notice.type === "conflict"
              ? "border-red-300 bg-red-50 text-red-950"
              : notice.type === "error"
              ? "border-amber-300 bg-amber-50 text-amber-950"
              : "border-emerald-300 bg-emerald-50 text-emerald-950"
          }`}
        >
          <div className="flex items-start gap-3">
            {notice.type === "conflict" ? (
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            ) : notice.type === "error" ? (
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            )}
            <div>
              <p className="text-sm font-extrabold">{notice.title}</p>
              <p className="mt-0.5 text-sm font-medium">{notice.message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="rounded-lg p-1 opacity-70 hover:bg-black/5 hover:opacity-100"
            aria-label="Dismiss notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {children({
        state,
        setState,
        session,
        refresh,
        notify: setNotice,
        handleError,
        switchToRole,
      })}

      <CognitoSignInModal
        open={cognitoModalOpen}
        onClose={() => setCognitoModalOpen(false)}
        onSignedIn={(nextSession) => {
          setSession(nextSession);
          setNotice({
            type: "success",
            title: `Signed in via Cognito (${nextSession.actorId})`,
            message: `Active role: ${nextSession.role}.`,
          });
        }}
      />
    </PlatformShell>
  );
}
