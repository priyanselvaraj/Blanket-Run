"use client";

import { useState } from "react";
import { PackagePlus, Warehouse } from "lucide-react";
import { adjustInventory } from "@/lib/api-client";
import type { AppStateSnapshot } from "@/lib/types";
import { ModulePageShell } from "../ModulePageShell";

interface InventoryClientProps {
  initialState: AppStateSnapshot;
  initialAwsError?: string | null;
}

export function InventoryClient({
  initialState,
  initialAwsError,
}: InventoryClientProps) {
  const [hubId, setHubId] = useState(
    initialState.collectionPoints[0]?.id || ""
  );
  const [blanketsDelta, setBlanketsDelta] = useState("10");
  const [jacketsDelta, setJacketsDelta] = useState("5");
  const [reason, setReason] = useState("Hub restock count");
  const [submitting, setSubmitting] = useState(false);

  return (
    <ModulePageShell
      initialState={initialState}
      initialAwsError={initialAwsError}
      title="Inventory Management"
      subtitle="Add blankets and jackets, monitor reserved vs distributed stock, and prevent negative hub counts"
    >
      {({ state, setState, session, notify, handleError, switchToRole }) => {
        const canManage =
          session.role === "coordinator" || session.role === "admin";

        const handleAdjust = async (e: React.FormEvent) => {
          e.preventDefault();
          setSubmitting(true);
          try {
            const next = await adjustInventory({
              collectionPointId: hubId || state.collectionPoints[0]?.id || "",
              blanketsDelta: Number(blanketsDelta || 0),
              jacketsDelta: Number(jacketsDelta || 0),
              reason,
            });
            setState(next);
            notify({
              type: "success",
              title: "Inventory Updated",
              message: "Collection hub stock levels adjusted atomically.",
            });
          } catch (err) {
            handleError(err);
          } finally {
            setSubmitting(false);
          }
        };

        return (
          <div className="space-y-6">
            {!canManage && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-3.5 text-xs font-medium text-amber-950">
                <span>
                  Updating hub stock requires <strong>Coordinator</strong> or{" "}
                  <strong>Admin</strong> role.
                </span>
                {state.mode === "mock" && (
                  <button
                    type="button"
                    onClick={() => switchToRole("coordinator")}
                    className="rounded-xl bg-slate-950 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-sky-700"
                  >
                    Switch to Coordinator
                  </button>
                )}
              </div>
            )}

            {/* Adjust Inventory Form */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-bold text-slate-950">
                Add or Adjust Hub Inventory
              </h2>
              <form
                onSubmit={handleAdjust}
                className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Collection Hub
                  </label>
                  <select
                    value={hubId}
                    onChange={(e) => setHubId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950"
                  >
                    {state.collectionPoints.map((cp) => (
                      <option key={cp.id} value={cp.id}>
                        {cp.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Blankets (+/-)
                  </label>
                  <input
                    type="number"
                    value={blanketsDelta}
                    onChange={(e) => setBlanketsDelta(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-950"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Jackets (+/-)
                  </label>
                  <input
                    type="number"
                    value={jacketsDelta}
                    onChange={(e) => setJacketsDelta(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-950"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Audit Reason
                  </label>
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-950"
                  />
                </div>

                <div className="flex justify-end sm:col-span-2 lg:col-span-4">
                  <button
                    type="submit"
                    disabled={submitting || !canManage}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-4 py-2 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-50"
                  >
                    <PackagePlus className="h-4 w-4" />
                    {submitting ? "Updating..." : "Apply Stock Adjustment"}
                  </button>
                </div>
              </form>
            </section>

            {/* Hub Inventory Ledger */}
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
                <div className="flex items-center gap-2">
                  <Warehouse className="h-4 w-4 text-sky-600" />
                  <h2 className="text-base font-bold text-slate-950">
                    Hub Stock Breakdown (Available · Reserved · Distributed)
                  </h2>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase text-slate-500">
                      <th className="px-6 py-3">Hub</th>
                      <th className="px-4 py-3">Blankets Avail</th>
                      <th className="px-4 py-3">Blankets Reserved</th>
                      <th className="px-4 py-3">Blankets Distributed</th>
                      <th className="px-4 py-3">Jackets Avail</th>
                      <th className="px-4 py-3">Jackets Reserved</th>
                      <th className="px-4 py-3">Jackets Distributed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {state.collectionPoints.map((cp) => {
                      const hubDel = state.deliveries.filter(
                        (d) => d.collectionPointId === cp.id
                      );
                      const bRes = hubDel
                        .filter((d) => d.status === "CLAIMED")
                        .reduce(
                          (s, d) =>
                            s + (d.blanketsNeeded ?? (d.itemType === "blankets" ? d.quantity : 0)),
                          0
                        );
                      const bDist = hubDel
                        .filter((d) => d.status === "DELIVERED")
                        .reduce(
                          (s, d) =>
                            s + (d.blanketsNeeded ?? (d.itemType === "blankets" ? d.quantity : 0)),
                          0
                        );
                      const jRes = hubDel
                        .filter((d) => d.status === "CLAIMED")
                        .reduce(
                          (s, d) =>
                            s + (d.jacketsNeeded ?? (d.itemType === "jackets" ? d.quantity : 0)),
                          0
                        );
                      const jDist = hubDel
                        .filter((d) => d.status === "DELIVERED")
                        .reduce(
                          (s, d) =>
                            s + (d.jacketsNeeded ?? (d.itemType === "jackets" ? d.quantity : 0)),
                          0
                        );

                      return (
                        <tr key={cp.id}>
                          <td className="px-6 py-4">
                            <p className="font-bold text-slate-950">{cp.name}</p>
                            <p className="text-xs text-slate-500">{cp.location}</p>
                          </td>
                          <td className="px-4 py-4 font-extrabold text-sky-700">
                            {cp.blanketsAvailable}
                          </td>
                          <td className="px-4 py-4 font-semibold text-amber-700">
                            {bRes}
                          </td>
                          <td className="px-4 py-4 font-semibold text-emerald-700">
                            {bDist}
                          </td>
                          <td className="px-4 py-4 font-extrabold text-indigo-700">
                            {cp.jacketsAvailable}
                          </td>
                          <td className="px-4 py-4 font-semibold text-amber-700">
                            {jRes}
                          </td>
                          <td className="px-4 py-4 font-semibold text-emerald-700">
                            {jDist}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        );
      }}
    </ModulePageShell>
  );
}
