"use client";

import { useState } from "react";
import { CheckCircle2, Clock, Truck, Undo2, UserCheck } from "lucide-react";
import { cancelClaimedDelivery, deliverPickup } from "@/lib/api-client";
import type { AppStateSnapshot, Delivery } from "@/lib/types";
import { ModulePageShell } from "../ModulePageShell";

interface DeliveriesClientProps {
  initialState: AppStateSnapshot;
  initialAwsError?: string | null;
}

export function DeliveriesClient({
  initialState,
  initialAwsError,
}: DeliveriesClientProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  return (
    <ModulePageShell
      initialState={initialState}
      initialAwsError={initialAwsError}
      title="Delivery Tracking"
      subtitle="Monitor in-transit volunteer pickups and completed night-shelter deliveries"
    >
      {({ state, setState, session, notify, handleError }) => {
        const active = state.deliveries.filter((d) => d.status === "CLAIMED");
        const completed = state.deliveries.filter(
          (d) => d.status === "DELIVERED"
        );

        const handleDeliver = async (del: Delivery) => {
          setBusyId(del.id);
          try {
            const next = await deliverPickup(del.id, del.volunteerName);
            setState(next);
            notify({
              type: "success",
              title: "Delivery Completed",
              message: `${del.quantity} ${del.itemType} confirmed at ${del.shelterName}.`,
            });
          } catch (err) {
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
              message: "Pickup reopened and inventory refunded.",
            });
          } catch (err) {
            handleError(err);
          } finally {
            setBusyId(null);
          }
        };

        return (
          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-950">
                  <Truck className="h-4 w-4 text-sky-600" />
                  In Transit ({active.length})
                </h2>
              </div>

              {active.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  No deliveries currently in transit.
                </p>
              ) : (
                <div className="space-y-3">
                  {active.map((del) => (
                    <div
                      key={del.id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-sky-200 bg-sky-50/40 p-4"
                    >
                      <div>
                        <p className="text-sm font-bold text-slate-950">
                          {del.shelterName}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {del.quantity} {del.itemType} · From{" "}
                          <strong>{del.collectionPointName}</strong>
                        </p>
                        <p className="mt-1 flex items-center gap-2 text-xs font-semibold text-slate-700">
                          <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                          Assigned to {del.volunteerName}
                          {del.claimedAt && (
                            <span className="inline-flex items-center gap-1 font-normal text-slate-500">
                              <Clock className="h-3 w-3" />
                              {new Date(del.claimedAt).toLocaleTimeString()}
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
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
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-slate-950">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Completed Deliveries ({completed.length})
              </h2>
              {completed.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  No completed deliveries recorded yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {completed.map((del) => (
                    <div
                      key={del.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3"
                    >
                      <div>
                        <p className="text-sm font-bold text-slate-950">
                          {del.shelterName}
                        </p>
                        <p className="text-xs text-slate-600">
                          {del.quantity} {del.itemType} delivered by{" "}
                          <strong>{del.volunteerName}</strong>
                        </p>
                      </div>
                      <span className="text-xs font-medium text-emerald-700">
                        {new Date(del.deliveredAt || del.updatedAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        );
      }}
    </ModulePageShell>
  );
}
