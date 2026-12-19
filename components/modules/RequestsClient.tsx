"use client";

import { useState } from "react";
import {
  CheckCircle2,
  HandHeart,
  Package,
  Search,
  Trash2,
  Undo2,
} from "lucide-react";
import {
  cancelClaimedDelivery,
  cancelDelivery,
  claimDelivery,
  deliverPickup,
} from "@/lib/api-client";
import type { AppStateSnapshot, Delivery, DeliveryStatus } from "@/lib/types";
import { ClaimModal } from "../ClaimModal";
import { ModulePageShell } from "../ModulePageShell";

interface RequestsClientProps {
  initialState: AppStateSnapshot;
  initialAwsError?: string | null;
}

export function RequestsClient({
  initialState,
  initialAwsError,
}: RequestsClientProps) {
  const [statusFilter, setStatusFilter] = useState<"ALL" | DeliveryStatus>(
    "ALL"
  );
  const [query, setQuery] = useState("");
  const [claimTarget, setClaimTarget] = useState<Delivery | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

  return (
    <ModulePageShell
      initialState={initialState}
      initialAwsError={initialAwsError}
      title="Pickup Requests"
      subtitle="Filter all shelter bundle requests, claim pickups atomically, or release/cancel assignments"
    >
      {({ state, setState, session, notify, handleError }) => {
        const canCancelOpen =
          session.role === "coordinator" || session.role === "admin";
        const filtered = state.deliveries.filter((d) => {
          if (statusFilter !== "ALL" && d.status !== statusFilter) return false;
          if (!query.trim()) return true;
          const q = query.toLowerCase();
          return (
            d.shelterName.toLowerCase().includes(q) ||
            d.collectionPointName.toLowerCase().includes(q) ||
            d.volunteerName.toLowerCase().includes(q)
          );
        });

        const handleClaim = async (id: string, volunteerName: string) => {
          setBusyId(id);
          try {
            const next = await claimDelivery(id, volunteerName);
            setState(next);
            setClaimTarget(null);
            notify({
              type: "success",
              title: "Pickup Claimed",
              message: `Assigned to ${volunteerName}.`,
            });
          } catch (err) {
            setClaimTarget(null);
            handleError(err);
          } finally {
            setBusyId(null);
          }
        };

        const handleRelease = async (id: string) => {
          setBusyId(id);
          try {
            const next = await cancelClaimedDelivery(id, session.actorId);
            setState(next);
            notify({
              type: "success",
              title: "Claim Released",
              message: "Pickup reopened and stock refunded.",
            });
          } catch (err) {
            handleError(err);
          } finally {
            setBusyId(null);
          }
        };

        const handleDeliver = async (del: Delivery) => {
          setBusyId(del.id);
          try {
            const next = await deliverPickup(del.id, del.volunteerName);
            setState(next);
            notify({
              type: "success",
              title: "Delivered",
              message: `${del.shelterName} marked delivered.`,
            });
          } catch (err) {
            handleError(err);
          } finally {
            setBusyId(null);
          }
        };

        const handleCancelOpen = async (id: string) => {
          setBusyId(id);
          try {
            const next = await cancelDelivery(id);
            setState(next);
            notify({
              type: "success",
              title: "Request Cancelled",
              message: "Open request removed.",
            });
          } catch (err) {
            handleError(err);
          } finally {
            setBusyId(null);
          }
        };

        return (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                {(["ALL", "OPEN", "CLAIMED", "DELIVERED"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStatusFilter(s)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                      statusFilter === s
                        ? "bg-slate-950 text-white"
                        : "text-slate-600 hover:text-slate-950"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search shelter, hub, or volunteer..."
                  className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-xs font-medium text-slate-950 focus:border-sky-600 focus:outline-none"
                />
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
                No matching pickup requests found.
              </div>
            ) : (
              <div className="space-y-3">
                {filtered.map((del) => (
                  <div
                    key={del.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            del.status === "OPEN"
                              ? "bg-amber-100 text-amber-800"
                              : del.status === "CLAIMED"
                              ? "bg-sky-100 text-sky-800"
                              : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          {del.status}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-800">
                          <Package className="h-3.5 w-3.5 text-sky-600" />
                          {del.quantity} {del.itemType}
                        </span>
                      </div>
                      <h3 className="mt-1.5 text-base font-bold text-slate-950">
                        {del.shelterName}
                      </h3>
                      <p className="text-xs text-slate-600">
                        Hub: <strong>{del.collectionPointName}</strong>
                        {del.volunteerName
                          ? ` · Volunteer: ${del.volunteerName}`
                          : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {del.status === "OPEN" && (
                        <>
                          <button
                            type="button"
                            onClick={() => setClaimTarget(del)}
                            disabled={busyId === del.id}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-700"
                          >
                            <HandHeart className="h-3.5 w-3.5" /> Claim Pickup
                          </button>
                          {canCancelOpen &&
                            (confirmCancelId === del.id ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmCancelId(null);
                                    handleCancelOpen(del.id);
                                  }}
                                  disabled={busyId === del.id}
                                  className="inline-flex items-center gap-1 rounded-xl bg-red-600 px-3 py-2 text-xs font-bold text-white hover:bg-red-700"
                                >
                                  Confirm Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmCancelId(null)}
                                  className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                                >
                                  Keep
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmCancelId(del.id)}
                                disabled={busyId === del.id}
                                className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Cancel
                              </button>
                            ))}
                        </>
                      )}

                      {del.status === "CLAIMED" && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleRelease(del.id)}
                            disabled={busyId === del.id}
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                          >
                            <Undo2 className="h-3.5 w-3.5" /> Release
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeliver(del)}
                            disabled={busyId === del.id}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Mark
                            Delivered
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <ClaimModal
              delivery={claimTarget}
              defaultVolunteerName={session.actorId}
              submitting={Boolean(claimTarget && busyId === claimTarget.id)}
              onClose={() => setClaimTarget(null)}
              onConfirm={handleClaim}
            />
          </div>
        );
      }}
    </ModulePageShell>
  );
}
