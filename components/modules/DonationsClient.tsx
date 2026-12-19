"use client";

import { useState } from "react";
import { HeartHandshake, PlusCircle } from "lucide-react";
import { recordDonation } from "@/lib/api-client";
import type { AppStateSnapshot, ItemType } from "@/lib/types";
import { ModulePageShell } from "../ModulePageShell";

interface DonationsClientProps {
  initialState: AppStateSnapshot;
  initialAwsError?: string | null;
}

export function DonationsClient({
  initialState,
  initialAwsError,
}: DonationsClientProps) {
  const [collectionPointId, setCollectionPointId] = useState(
    initialState.collectionPoints[0]?.id || ""
  );
  const [donorLabel, setDonorLabel] = useState("");
  const [itemType, setItemType] = useState<ItemType>("blankets");
  const [quantity, setQuantity] = useState("20");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  return (
    <ModulePageShell
      initialState={initialState}
      initialAwsError={initialAwsError}
      title="Donation Management"
      subtitle="Log incoming winter bundle donations and automatically credit collection hub inventory"
    >
      {({ state, setState, session, notify, handleError, switchToRole }) => {
        const canManage =
          session.role === "coordinator" || session.role === "admin";

        const handleRecord = async (e: React.FormEvent) => {
          e.preventDefault();
          setSubmitting(true);
          try {
            const next = await recordDonation({
              collectionPointId:
                collectionPointId || state.collectionPoints[0]?.id || "",
              donorLabel,
              itemType,
              quantity: Number(quantity),
              notes: notes || undefined,
            });
            setState(next);
            setDonorLabel("");
            setQuantity("20");
            setNotes("");
            notify({
              type: "success",
              title: "Donation Recorded",
              message: `Credited +${quantity} ${itemType} to collection hub stock.`,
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
                  Recording incoming donations requires{" "}
                  <strong>Coordinator</strong> or <strong>Admin</strong> role.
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

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-bold text-slate-950">
                Record Incoming Donation
              </h2>
              <form
                onSubmit={handleRecord}
                className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Donor / Organization
                  </label>
                  <input
                    type="text"
                    required
                    value={donorLabel}
                    onChange={(e) => setDonorLabel(e.target.value)}
                    placeholder="e.g. RWA Sector 14"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Destination Hub
                  </label>
                  <select
                    value={collectionPointId}
                    onChange={(e) => setCollectionPointId(e.target.value)}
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
                    Item Type &amp; Qty
                  </label>
                  <div className="mt-1 flex gap-2">
                    <select
                      value={itemType}
                      onChange={(e) => setItemType(e.target.value as ItemType)}
                      className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-950"
                    >
                      <option value="blankets">Blankets</option>
                      <option value="jackets">Jackets</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={2000}
                      required
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      className="w-24 rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-950"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Bundle Notes
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Size / condition"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-950"
                  />
                </div>
                <div className="flex justify-end sm:col-span-2 lg:col-span-4">
                  <button
                    type="submit"
                    disabled={submitting || !canManage}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-4 py-2 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-50"
                  >
                    <PlusCircle className="h-4 w-4" />
                    {submitting ? "Recording..." : "Record Donation"}
                  </button>
                </div>
              </form>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-4 flex items-center gap-2">
                <HeartHandshake className="h-4 w-4 text-emerald-600" />
                <h2 className="text-base font-bold text-slate-950">
                  Recent Donations ({state.donations.length})
                </h2>
              </div>
              {state.donations.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  No donations logged yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {state.donations.map((don) => (
                    <div
                      key={don.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                    >
                      <div>
                        <p className="text-sm font-bold text-slate-950">
                          {don.donorLabel}
                        </p>
                        <p className="text-xs text-slate-600">
                          Credited to <strong>{don.collectionPointName}</strong>{" "}
                          {don.notes ? `· ${don.notes}` : ""}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="inline-flex rounded-full bg-emerald-100 px-3 py-0.5 text-xs font-bold text-emerald-800">
                          +{don.quantity} {don.itemType}
                        </span>
                        <p className="mt-1 text-[11px] text-slate-400">
                          Recorded by {don.recordedBy}
                        </p>
                      </div>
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
