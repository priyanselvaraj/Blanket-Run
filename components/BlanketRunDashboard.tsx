"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  HandHeart,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  cancelClaimedDelivery,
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
  fetchCurrentSessionFromServer,
  isCognitoEnabled,
  logoutSession,
  parseCognitoCallbackHash,
  readAuthSession,
  switchDemoRoleOnServer,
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
import { PlatformShell } from "./PlatformShell";
import { VolunteerView } from "./VolunteerView";

interface BlanketRunDashboardProps {
  initialState: AppStateSnapshot;
  initialAwsError?: string | null;
  defaultTab?: "volunteer" | "coordinator";
}

type ActiveTab = "volunteer" | "coordinator";

interface BannerNotice {
  type: "conflict" | "success" | "error";
  title: string;
  message: string;
}

export function BlanketRunDashboard({
  initialState,
  initialAwsError = null,
  defaultTab = "volunteer",
}: BlanketRunDashboardProps) {
  const [state, setState] = useState<AppStateSnapshot>(initialState);
  const [activeTab, setActiveTab] = useState<ActiveTab>(defaultTab);
  const [activityOpen, setActivityOpen] = useState(true);
  const [claimTarget, setClaimTarget] = useState<Delivery | null>(null);
  const [busyDeliveryId, setBusyDeliveryId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(
    initialAwsError
      ? {
          type: "error",
          title: "AWS Production Configuration Error",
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
      const callbackSession = parseCognitoCallbackHash();
      if (callbackSession) {
        if (active) setSession(callbackSession);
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
          // Non-blocking fallback
        }
      }
    }
    initAuth();
    return () => {
      active = false;
    };
  }, [initialState.mode]);

  useEffect(() => {
    if (
      initialState.mode === "aws" &&
      initialState.collectionPoints.length === 0 &&
      !initialAwsError
    ) {
      fetchAppState()
        .then((next) => setState(next))
        .catch((err) => {
          setNotice({
            type: "error",
            title: "AWS Connection Failed",
            message:
              err instanceof Error
                ? err.message
                : "Could not reach AWS backend.",
          });
        });
    }
  }, [initialState.mode, initialState.collectionPoints.length, initialAwsError]);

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

  const handleSwitchDemoRole = async (role: UserRole) => {
    try {
      const next = await switchDemoRoleOnServer(role);
      setSession(next);
      setNotice({
        type: "success",
        title: `Signed in as ${next.actorId}`,
        message: `Verified server session switched to ${role.toUpperCase()} role.`,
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

  const handleCognitoLoginClick = () => {
    const hostedUrl = buildCognitoHostedUiUrl();
    if (hostedUrl) {
      window.location.href = hostedUrl;
      return;
    }
    setCognitoModalOpen(true);
  };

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

  const handleCancelClaim = async (deliveryId: string) => {
    setBusyDeliveryId(deliveryId);
    try {
      const next = await cancelClaimedDelivery(deliveryId, session.actorId);
      setState(next);
      setNotice({
        type: "success",
        title: "Claim Released",
        message: "Pickup reopened and reserved stock refunded to collection hub.",
      });
    } catch (err) {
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
        message: "Restored 4 Indian winter collection points, shelters, and seed requests.",
      });
    } catch (err) {
      handleError(err);
    } finally {
      setRefreshing(false);
    }
  };

  const headerActions = (
    <>
      <nav
        aria-label="Dispatch Mode Tabs"
        className="inline-flex rounded-xl bg-slate-900 p-1 ring-1 ring-slate-800"
      >
        <button
          type="button"
          onClick={() => setActiveTab("volunteer")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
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
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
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

      {state.mode === "mock" && (
        <button
          type="button"
          onClick={handleResetDemo}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
          title="Restore seed hubs and requests"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Demo
        </button>
      )}

      {!activityOpen && (
        <button
          type="button"
          onClick={() => setActivityOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
        >
          <Activity className="h-3.5 w-3.5 text-sky-400" />
          Activity ({state.activityLog.length})
        </button>
      )}
    </>
  );

  return (
    <PlatformShell
      mode={state.mode}
      session={session}
      cognitoEnabled={cognitoEnabled}
      onSwitchDemoRole={handleSwitchDemoRole}
      onSignOut={handleSignOut}
      onCognitoClick={handleCognitoLoginClick}
      headerActions={headerActions}
    >
      {/* Conflict / Status Toast Banner */}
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

      {/* Race-Condition Testing Info Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-200 bg-white px-4 py-2.5 text-xs text-slate-600 shadow-xs">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 text-sky-600" />
          <span>
            <strong>Atomic Lock Active:</strong> Open two tabs and race{" "}
            <em>Claim Pickup</em> on the same request to see one win (
            <code className="font-mono font-semibold">200</code>) and one
            conflict (<code className="font-mono font-semibold">409</code>).
          </span>
        </div>
        <span className="font-mono text-[11px] text-slate-400">
          {state.analytics.completedDeliveries} delivered ·{" "}
          {state.analytics.conflictsBlocked} conflicts blocked
        </span>
      </div>

      <div
        className={`grid grid-cols-1 gap-6 ${
          activityOpen ? "xl:grid-cols-[1fr_320px]" : ""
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
              onCancelClaim={handleCancelClaim}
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
    </PlatformShell>
  );
}
