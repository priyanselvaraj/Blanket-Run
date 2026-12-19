"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Database,
  HandHeart,
  KeyRound,
  LogIn,
  LogOut,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Snowflake,
  UserCheck,
  UserCog,
  UserPlus,
  X,
} from "lucide-react";
import {
  cancelDelivery,
  claimDelivery,
  ClientConflictError,
  createDelivery,
  deliverPickup,
  fetchAppState,
  resetDemo,
  updateDelivery,
} from "@/lib/api-client";
import {
  buildCognitoHostedUiUrl,
  createDemoSession,
  isCognitoEnabled,
  parseCognitoCallbackHash,
  readAuthSession,
  saveAuthSession,
  signOutToDemo,
  type AuthSession,
  type UserRole,
} from "@/lib/auth";
import type {
  AppStateSnapshot,
  CreateDeliveryInput,
  Delivery,
} from "@/lib/types";
import { ActivityLogSidebar } from "./ActivityLogSidebar";
import { ClaimModal } from "./ClaimModal";
import { CognitoSignInModal } from "./CognitoSignInModal";
import { CoordinatorView } from "./CoordinatorView";
import { VolunteerView } from "./VolunteerView";

interface BlanketRunDashboardProps {
  initialState: AppStateSnapshot;
}

type ActiveTab = "volunteer" | "coordinator";

interface BannerNotice {
  type: "conflict" | "success" | "error";
  title: string;
  message: string;
}

export function BlanketRunDashboard({ initialState }: BlanketRunDashboardProps) {
  const [state, setState] = useState<AppStateSnapshot>(initialState);
  const [activeTab, setActiveTab] = useState<ActiveTab>("volunteer");
  const [activityOpen, setActivityOpen] = useState(true);
  const [claimTarget, setClaimTarget] = useState<Delivery | null>(null);
  const [busyDeliveryId, setBusyDeliveryId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [session, setSession] = useState<AuthSession>(() =>
    createDemoSession("volunteer")
  );
  const [cognitoModalOpen, setCognitoModalOpen] = useState(false);
  const cognitoEnabled = isCognitoEnabled();

  useEffect(() => {
    const callbackSession = parseCognitoCallbackHash();
    const resolved = callbackSession ?? readAuthSession();
    setSession(resolved);
  }, []);

  useEffect(() => {
    if (initialState.mode === "aws" && initialState.collectionPoints.length === 0) {
      fetchAppState()
        .then((next) => setState(next))
        .catch(() => {
          // Leave empty state until user configures API URL or refreshes
        });
    }
  }, [initialState.mode, initialState.collectionPoints.length]);

  const handleSwitchDemoRole = (role: UserRole) => {
    const next = saveAuthSession(createDemoSession(role));
    setSession(next);
    setNotice({
      type: "success",
      title: `Signed in as ${next.actorId}`,
      message: `Active role switched to ${role === "coordinator" ? "Shelter Coordinator" : "Volunteer"}.`,
    });
  };

  const handleCognitoLoginClick = () => {
    const hostedUrl = buildCognitoHostedUiUrl();
    if (hostedUrl) {
      window.location.href = hostedUrl;
      return;
    }
    setCognitoModalOpen(true);
  };

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const next = await fetchAppState();
      setState(next);
    } catch (err) {
      setNotice({
        type: "error",
        title: "Refresh failed",
        message: err instanceof Error ? err.message : "Could not refresh data.",
      });
    } finally {
      setRefreshing(false);
    }
  }, []);

  const handleError = useCallback((err: unknown) => {
    if (err instanceof ClientConflictError) {
      if (err.state) {
        setState(err.state);
      }
      setNotice({
        type: "conflict",
        title: "Race-Condition Conflict Blocked",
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

  const handleConfirmClaim = async (
    deliveryId: string,
    volunteerName: string
  ) => {
    setBusyDeliveryId(deliveryId);
    try {
      const next = await claimDelivery(deliveryId, volunteerName);
      setState(next);
      setClaimTarget(null);
      setNotice({
        type: "success",
        title: "Pickup Reserved",
        message: `Assigned to ${volunteerName}. Collection point inventory updated atomically.`,
      });
    } catch (err) {
      setClaimTarget(null);
      handleError(err);
    } finally {
      setBusyDeliveryId(null);
    }
  };

  const handleMarkDelivered = async (deliveryId: string) => {
    setBusyDeliveryId(deliveryId);
    try {
      const target = state.deliveries.find((d) => d.id === deliveryId);
      const next = await deliverPickup(deliveryId, target?.volunteerName);
      setState(next);
      setNotice({
        type: "success",
        title: "Delivery Completed",
        message: "Shelter delivery confirmed and logged.",
      });
    } catch (err) {
      handleError(err);
    } finally {
      setBusyDeliveryId(null);
    }
  };

  const handleCreateDelivery = async (input: CreateDeliveryInput) => {
    const next = await createDelivery(input);
    setState(next);
    setNotice({
      type: "success",
      title: "Urgent Request Posted",
      message: `Posted ${input.quantity} ${input.itemType} for ${input.shelterName}.`,
    });
  };

  const handleUpdateDelivery = async (
    delivery: Delivery,
    updates: { quantity: number; collectionPointId: string }
  ) => {
    setBusyDeliveryId(delivery.id);
    try {
      const next = await updateDelivery(delivery.id, {
        quantity: updates.quantity,
        collectionPointId: updates.collectionPointId,
        version: delivery.version,
        itemType: delivery.itemType,
      });
      setState(next);
      setNotice({
        type: "success",
        title: "Request Updated",
        message: `Updated ${delivery.shelterName} to ${updates.quantity} ${delivery.itemType}.`,
      });
    } catch (err) {
      handleError(err);
    } finally {
      setBusyDeliveryId(null);
    }
  };

  const handleCancelDelivery = async (deliveryId: string) => {
    setBusyDeliveryId(deliveryId);
    try {
      const next = await cancelDelivery(deliveryId);
      setState(next);
      setNotice({
        type: "success",
        title: "Request Cancelled",
        message: "Open shelter request removed.",
      });
    } catch (err) {
      handleError(err);
    } finally {
      setBusyDeliveryId(null);
    }
  };

  const handleResetDemo = async () => {
    setRefreshing(true);
    try {
      const next = await resetDemo();
      setState(next);
      setNotice({
        type: "success",
        title: "Demo Reset",
        message: "Restored 4 Indian winter collection points and seed requests.",
      });
    } catch (err) {
      handleError(err);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f7fb] text-slate-950">
      {/* Top Header */}
      <header className="border-b border-slate-200 bg-slate-950 text-white shadow-sm">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-500 text-slate-950 shadow-inner">
              <Snowflake className="h-6 w-6 stroke-[2.25]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-extrabold tracking-tight text-white">
                  Blanket Run
                </h1>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                    state.mode === "mock"
                      ? "border-sky-400/30 bg-sky-500/15 text-sky-300"
                      : "border-emerald-400/40 bg-emerald-500/20 text-emerald-300"
                  }`}
                >
                  <Database className="h-3 w-3" />
                  {state.mode === "mock"
                    ? "Mock Mode · Atomic Lock (Local)"
                    : "Live AWS · DynamoDB Lock"}
                </span>
              </div>
              <p className="text-xs font-medium text-slate-300">
                Winter relief dispatch between city hubs &amp; night shelters
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <nav
              aria-label="Primary Views"
              className="inline-flex rounded-xl bg-slate-900 p-1 ring-1 ring-slate-800"
            >
              <button
                type="button"
                onClick={() => setActiveTab("volunteer")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                  activeTab === "volunteer"
                    ? "bg-white text-slate-950 shadow-sm"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <HandHeart className="h-3.5 w-3.5" />
                Volunteer View
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("coordinator")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                  activeTab === "coordinator"
                    ? "bg-white text-slate-950 shadow-sm"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <ClipboardList className="h-3.5 w-3.5" />
                Shelter / Coordinator
              </button>
            </nav>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              title="Refresh stock & requests"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              Refresh
            </button>

            <button
              type="button"
              onClick={handleResetDemo}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              title="Restore seed hubs and requests"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {state.mode === "mock" ? "Reset Demo" : "Reset Hubs"}
            </button>

            {!activityOpen && (
              <button
                type="button"
                onClick={() => setActivityOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
              >
                <Activity className="h-3.5 w-3.5 text-sky-400" />
                Activity Log ({state.activityLog.length})
              </button>
            )}

            <div className="inline-flex items-center gap-2 border-l border-slate-800 pl-2.5">
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-bold text-white transition-colors hover:border-sky-400 hover:bg-slate-800"
              >
                <LogIn className="h-3.5 w-3.5 text-sky-400" />
                Login
              </Link>
              <Link
                href="/register"
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-sm transition-colors hover:bg-sky-400"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Register
              </Link>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Conflict / Status Toast Banner */}
        {notice && (
          <div
            role="alert"
            className={`mb-6 flex items-start justify-between gap-4 rounded-2xl border px-5 py-4 shadow-sm ${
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

        {/* Role / Auth & Race-Condition Hint Bar */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 shadow-xs">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-sky-600" />
            <span>
              <strong>Atomic Lock Active:</strong> Open two tabs and race{" "}
              <em>Claim Pickup</em> on the same request to see one win (
              <code className="font-mono font-semibold">200</code>) and one
              conflict (<code className="font-mono font-semibold">409</code>).
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-800">
              {session.role === "coordinator" ? (
                <UserCog className="h-3.5 w-3.5 text-indigo-600" />
              ) : (
                <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
              )}
              {session.actorId} ·{" "}
              <span className="capitalize">{session.role}</span>
              <span className="text-[10px] font-medium text-slate-400">
                (
                {session.provider === "cognito"
                  ? "Cognito"
                  : session.provider === "local"
                  ? "Account"
                  : "Demo"}
                )
              </span>
            </span>

            {session.provider !== "demo" && (
              <button
                type="button"
                onClick={() => {
                  const next = signOutToDemo();
                  setSession(next);
                  setNotice({
                    type: "success",
                    title: "Signed out",
                    message: "Returned to Demo Volunteer mode.",
                  });
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="h-3 w-3" />
                Sign Out
              </button>
            )}

            {cognitoEnabled ? (
              <>
                <button
                  type="button"
                  onClick={handleCognitoLoginClick}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-950 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-sky-700"
                >
                  <KeyRound className="h-3 w-3" />
                  Sign in with Cognito
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleSwitchDemoRole(
                      session.role === "coordinator" ? "volunteer" : "coordinator"
                    )
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Demo:{" "}
                  {session.role === "coordinator" ? "Volunteer" : "Coordinator"}
                </button>
              </>
            ) : (
              <div
                className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5"
                role="group"
                aria-label="1-Click Demo Role Sign-in"
              >
                <button
                  type="button"
                  onClick={() => handleSwitchDemoRole("volunteer")}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    session.role === "volunteer"
                      ? "bg-white text-slate-950 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Demo Volunteer
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchDemoRole("coordinator")}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    session.role === "coordinator"
                      ? "bg-white text-slate-950 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Demo Coordinator
                </button>
              </div>
            )}
          </div>
        </div>

        <div
          className={`grid grid-cols-1 gap-6 ${
            activityOpen ? "lg:grid-cols-[1fr_340px]" : ""
          }`}
        >
          <div className="min-w-0">
            {activeTab === "volunteer" ? (
              <VolunteerView
                collectionPoints={state.collectionPoints}
                deliveries={state.deliveries}
                busyDeliveryId={busyDeliveryId}
                onSelectClaim={(delivery) => setClaimTarget(delivery)}
                onMarkDelivered={handleMarkDelivered}
              />
            ) : (
              <CoordinatorView
                collectionPoints={state.collectionPoints}
                deliveries={state.deliveries}
                busyDeliveryId={busyDeliveryId}
                userRole={session.role}
                actorId={session.actorId}
                onSwitchToCoordinator={() => handleSwitchDemoRole("coordinator")}
                onCreateDelivery={handleCreateDelivery}
                onUpdateDelivery={handleUpdateDelivery}
                onCancelDelivery={handleCancelDelivery}
                onMarkDelivered={(del) => handleMarkDelivered(del.id)}
              />
            )}
          </div>

          <ActivityLogSidebar
            entries={state.activityLog}
            isOpen={activityOpen}
            onToggle={() => setActivityOpen((prev) => !prev)}
          />
        </div>
      </main>

      <ClaimModal
        delivery={claimTarget}
        defaultVolunteerName={session.actorId}
        submitting={Boolean(claimTarget && busyDeliveryId === claimTarget.id)}
        onClose={() => setClaimTarget(null)}
        onConfirm={handleConfirmClaim}
      />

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
    </div>
  );
}
