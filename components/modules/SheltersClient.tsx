"use client";

import { useState } from "react";
import {
  Building2,
  Check,
  Edit3,
  MapPin,
  Navigation,
  PlusCircle,
  Users,
  X,
} from "lucide-react";
import { createShelter, updateShelter } from "@/lib/api-client";
import { haversineDistanceKm } from "@/lib/geo";
import type { AppStateSnapshot, Shelter } from "@/lib/types";
import { ModulePageShell } from "../ModulePageShell";

interface SheltersClientProps {
  initialState: AppStateSnapshot;
  initialAwsError?: string | null;
}

export function SheltersClient({
  initialState,
  initialAwsError,
}: SheltersClientProps) {
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [area, setArea] = useState("");
  const [capacity, setCapacity] = useState("80");
  const [notes, setNotes] = useState("");
  const [selectedHubId, setSelectedHubId] = useState(
    initialState.collectionPoints[0]?.id || ""
  );
  const [submitting, setSubmitting] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAddress, setEditAddress] = useState("");
  const [editArea, setEditArea] = useState("");
  const [editCapacity, setEditCapacity] = useState("");

  const startEdit = (s: Shelter) => {
    setEditingId(s.id);
    setEditAddress(s.address);
    setEditArea(s.area);
    setEditCapacity(String(s.capacity));
  };

  return (
    <ModulePageShell
      initialState={initialState}
      initialAwsError={initialAwsError}
      title="Shelter Management"
      subtitle="Register night shelters, manage locations & capacity, and measure distance from collection hubs"
    >
      {({ state, setState, session, notify, handleError, switchToRole }) => {
        const canManage =
          session.role === "coordinator" || session.role === "admin";
        const referenceHub =
          state.collectionPoints.find((h) => h.id === selectedHubId) ??
          state.collectionPoints[0];

        const handleCreate = async (e: React.FormEvent) => {
          e.preventDefault();
          setSubmitting(true);
          try {
            const next = await createShelter({
              name,
              address,
              area,
              capacity: Number(capacity),
              notes: notes || undefined,
            });
            setState(next);
            setName("");
            setAddress("");
            setArea("");
            setCapacity("80");
            setNotes("");
            notify({
              type: "success",
              title: "Shelter Registered",
              message: `Added ${name} to active relief shelters.`,
            });
          } catch (err) {
            handleError(err);
          } finally {
            setSubmitting(false);
          }
        };

        const handleSaveEdit = async (shelterId: string) => {
          try {
            const next = await updateShelter(shelterId, {
              address: editAddress,
              area: editArea,
              capacity: Number(editCapacity),
            });
            setState(next);
            setEditingId(null);
            notify({
              type: "success",
              title: "Shelter Updated",
              message: "Shelter details saved.",
            });
          } catch (err) {
            handleError(err);
          }
        };

        return (
          <div className="space-y-6">
            {!canManage && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-3.5 text-xs font-medium text-amber-950">
                <span>
                  Registering or editing shelters requires{" "}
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

            {/* Register Shelter Form */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-bold text-slate-950">
                Register New Night Shelter
              </h2>
              <form
                onSubmit={handleCreate}
                className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Shelter Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Anand Vihar Winter Relief Camp"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-950 focus:border-sky-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Area / District
                  </label>
                  <input
                    type="text"
                    required
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    placeholder="e.g. East Delhi"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-950 focus:border-sky-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Street Address
                  </label>
                  <input
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Full street address and landmark"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-950 focus:border-sky-600 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Bed Capacity
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={5000}
                      required
                      value={capacity}
                      onChange={(e) => setCapacity(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-950 focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Notes (Optional)
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Gate / access info"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-950 focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                </div>
                <div className="flex justify-end md:col-span-2">
                  <button
                    type="submit"
                    disabled={submitting || !canManage}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-4 py-2 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-50"
                  >
                    <PlusCircle className="h-4 w-4" />
                    {submitting ? "Registering..." : "Register Shelter"}
                  </button>
                </div>
              </form>
            </section>

            {/* Distance-Aware Shelter Directory */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-950">
                    Registered Shelters ({state.shelters.length})
                  </h2>
                  <p className="text-xs text-slate-600">
                    Distance calculated from selected collection hub when coordinates are available
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Navigation className="h-4 w-4 text-sky-600" />
                  <select
                    value={referenceHub?.id || ""}
                    onChange={(e) => setSelectedHubId(e.target.value)}
                    aria-label="Reference hub for distance"
                    className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900"
                  >
                    {state.collectionPoints.map((h) => (
                      <option key={h.id} value={h.id}>
                        From: {h.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {state.shelters.map((s) => {
                  const distKm = referenceHub
                    ? haversineDistanceKm(
                        referenceHub.lat,
                        referenceHub.lng,
                        s.lat,
                        s.lng
                      )
                    : null;
                  const openCount = state.deliveries.filter(
                    (d) => d.shelterName === s.name && d.status !== "DELIVERED"
                  ).length;
                  const isEditing = editingId === s.id;

                  return (
                    <div
                      key={s.id}
                      className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Building2 className="h-4 w-4 text-sky-700" />
                          <h3 className="text-sm font-bold text-slate-950">
                            {s.name}
                          </h3>
                        </div>
                        {distKm !== null && (
                          <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-[11px] font-bold text-sky-800">
                            ~{distKm} km
                          </span>
                        )}
                      </div>

                      {isEditing ? (
                        <div className="mt-3 space-y-2">
                          <input
                            type="text"
                            value={editAddress}
                            onChange={(e) => setEditAddress(e.target.value)}
                            className="w-full rounded-lg border border-sky-400 bg-white px-2.5 py-1.5 text-xs"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={editArea}
                              onChange={(e) => setEditArea(e.target.value)}
                              className="rounded-lg border border-sky-400 bg-white px-2.5 py-1.5 text-xs"
                            />
                            <input
                              type="number"
                              value={editCapacity}
                              onChange={(e) => setEditCapacity(e.target.value)}
                              className="rounded-lg border border-sky-400 bg-white px-2.5 py-1.5 text-xs"
                            />
                          </div>
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleSaveEdit(s.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white"
                            >
                              <Check className="h-3.5 w-3.5" /> Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-200 px-2.5 py-1 text-xs font-bold text-slate-700"
                            >
                              <X className="h-3.5 w-3.5" /> Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className="mt-2 flex items-start gap-1.5 text-xs text-slate-600">
                            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                            <span>
                              {s.address} · <strong>{s.area}</strong>
                            </span>
                          </p>
                          {s.notes && (
                            <p className="mt-1.5 text-xs text-slate-500">
                              {s.notes}
                            </p>
                          )}
                          <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-2.5 text-xs">
                            <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                              <Users className="h-3.5 w-3.5 text-slate-400" />
                              Capacity: {s.capacity} · Active bundles:{" "}
                              {openCount}
                            </span>
                            {canManage && (
                              <button
                                type="button"
                                onClick={() => startEdit(s)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                <Edit3 className="h-3 w-3" /> Edit
                              </button>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        );
      }}
    </ModulePageShell>
  );
}
