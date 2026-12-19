"use client";

import { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Edit3,
  PlusCircle,
  ShieldAlert,
  Trash2,
  UserCog,
  X,
} from "lucide-react";
import type { UserRole } from "@/lib/auth";
import type {
  CollectionPoint,
  CreateDeliveryInput,
  Delivery,
  ItemType,
} from "@/lib/types";

interface CoordinatorViewProps {
  collectionPoints: CollectionPoint[];
  deliveries: Delivery[];
  busyDeliveryId: string | null;
  userRole: UserRole;
  actorId: string;
  onSwitchToCoordinator: () => void;
  onCreateDelivery: (input: CreateDeliveryInput) => Promise<void>;
  onUpdateDelivery: (
    delivery: Delivery,
    updates: { quantity: number; collectionPointId: string }
  ) => Promise<void>;
  onCancelDelivery: (deliveryId: string) => Promise<void>;
  onMarkDelivered: (delivery: Delivery) => Promise<void>;
}

const SHELTER_SUGGESTIONS = [
  "Lodhi Road Night Shelter",
  "Sarai Kale Khan Rain Basera",
  "Anand Vihar Winter Relief Camp",
  "Jama Masjid Gate 2 Shelter",
];

const STATUS_BADGES = {
  OPEN: "bg-amber-100 text-amber-800",
  CLAIMED: "bg-sky-100 text-sky-800",
  DELIVERED: "bg-emerald-100 text-emerald-800",
};

export function CoordinatorView({
  collectionPoints,
  deliveries,
  busyDeliveryId,
  userRole,
  actorId,
  onSwitchToCoordinator,
  onCreateDelivery,
  onUpdateDelivery,
  onCancelDelivery,
  onMarkDelivered,
}: CoordinatorViewProps) {
  const isCoordinator = userRole === "coordinator" || userRole === "admin";
  const [shelterName, setShelterName] = useState("");
  const [itemType, setItemType] = useState<ItemType>("blankets");
  const [collectionPointId, setCollectionPointId] = useState(
    collectionPoints[0]?.id ?? ""
  );
  const [quantity, setQuantity] = useState("15");
  const [coordinatorName, setCoordinatorName] = useState(
    actorId || "Shelter Coordinator"
  );
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    if (actorId && isCoordinator) {
      setCoordinatorName(actorId);
    }
  }, [actorId, isCoordinator]);

  // Inline mid-route quantity & hub editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingQty, setEditingQty] = useState<string>("");
  const [editingHubId, setEditingHubId] = useState<string>("");
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

  const selectedCp =
    collectionPoints.find((cp) => cp.id === collectionPointId) ??
    collectionPoints[0];
  const maxAvailable = selectedCp
    ? itemType === "blankets"
      ? selectedCp.blanketsAvailable
      : selectedCp.jacketsAvailable
    : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    const trimmedShelter = shelterName.trim();
    const parsedQty = Number(quantity);

    if (!trimmedShelter) {
      setFormError("Please enter a destination shelter name.");
      return;
    }
    if (!selectedCp) {
      setFormError("Please select a collection point.");
      return;
    }
    if (!Number.isInteger(parsedQty) || parsedQty < 1) {
      setFormError("Quantity must be a whole number of at least 1.");
      return;
    }
    if (parsedQty > maxAvailable) {
      setFormError(
        `${selectedCp.name} only has ${maxAvailable} ${itemType} available.`
      );
      return;
    }

    setSubmitting(true);
    try {
      await onCreateDelivery({
        shelterName: trimmedShelter,
        itemType,
        quantity: parsedQty,
        collectionPointId: selectedCp.id,
        coordinatorName: coordinatorName.trim() || "Shelter Coordinator",
      });
      setShelterName("");
      setQuantity("15");
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Could not post request."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (delivery: Delivery) => {
    setEditingId(delivery.id);
    setEditingQty(String(delivery.quantity));
    setEditingHubId(delivery.collectionPointId);
  };

  const saveEdit = async (delivery: Delivery) => {
    const parsed = Number(editingQty);
    if (!Number.isInteger(parsed) || parsed < 1) return;
    await onUpdateDelivery(delivery, {
      quantity: parsed,
      collectionPointId: editingHubId || delivery.collectionPointId,
    });
    setEditingId(null);
  };

  return (
    <div className="space-y-8">
      {!isCoordinator && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 text-amber-950 shadow-sm"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="text-sm font-extrabold">
                Coordinator Role Required to Post or Edit Requests
              </p>
              <p className="mt-0.5 text-xs font-medium text-amber-900">
                You are currently signed in as <strong>{actorId}</strong> (Volunteer). Switch roles in 1 click to post, edit mid-route, or cancel requests.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onSwitchToCoordinator}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-sky-700"
          >
            <UserCog className="h-4 w-4" />
            Switch to Coordinator Role
          </button>
        </div>
      )}

      {/* Post Urgent Shelter Request Form */}
      <section
        aria-label="Post New Urgent Shelter Request"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-950">
              Post Urgent Shelter Request
            </h2>
            <p className="text-sm text-slate-600">
              Dispatch a new winter blanket or jacket request for nearby volunteers to claim
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            Coordinator Console
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label
                htmlFor="shelter-name"
                className="block text-sm font-semibold text-slate-900"
              >
                Shelter Name
              </label>
              <input
                id="shelter-name"
                type="text"
                value={shelterName}
                onChange={(e) => setShelterName(e.target.value)}
                placeholder="e.g. Rain Basera Kashmere Gate"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {SHELTER_SUGGESTIONS.map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => setShelterName(name)}
                    className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800"
                  >
                    + {name}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="collection-point"
                className="block text-sm font-semibold text-slate-900"
              >
                Collection Point
              </label>
              <select
                id="collection-point"
                value={selectedCp?.id ?? ""}
                onChange={(e) => setCollectionPointId(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
              >
                {collectionPoints.map((cp) => (
                  <option key={cp.id} value={cp.id}>
                    {cp.name} ({cp.blanketsAvailable} blankets, {cp.jacketsAvailable}{" "}
                    jackets)
                  </option>
                ))}
              </select>
              {selectedCp && (
                <p className="mt-1.5 text-xs text-slate-500">
                  Hub location: {selectedCp.location}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="item-type"
                className="block text-sm font-semibold text-slate-900"
              >
                Item Type
              </label>
              <select
                id="item-type"
                value={itemType}
                onChange={(e) => setItemType(e.target.value as ItemType)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
              >
                <option value="blankets">Blankets</option>
                <option value="jackets">Jackets</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="request-quantity"
                className="block text-sm font-semibold text-slate-900"
              >
                Quantity{" "}
                <span className="text-xs font-medium text-slate-500">
                  (Max {maxAvailable} available)
                </span>
              </label>
              <input
                id="request-quantity"
                type="number"
                min={1}
                max={Math.max(1, maxAvailable)}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
              />
            </div>

            <div>
              <label
                htmlFor="coordinator-name"
                className="block text-sm font-semibold text-slate-900"
              >
                Posted By
              </label>
              <input
                id="coordinator-name"
                type="text"
                value={coordinatorName}
                onChange={(e) => setCoordinatorName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
              />
            </div>
          </div>

          {formError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
              {formError}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting || !isCoordinator}
              title={!isCoordinator ? "Switch to Coordinator role to post" : undefined}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <PlusCircle className="h-4 w-4" />
              {submitting ? "Posting Request..." : "Post Urgent Request"}
            </button>
          </div>
        </form>
      </section>

      {/* Deliveries & Active Pickups Table */}
      <section
        aria-label="Active and Claimed Deliveries Table"
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-950">
              All Deliveries &amp; Claimed Pickups
            </h2>
            <p className="text-sm text-slate-600">
              Track volunteer assignments, edit quantities mid-route, or cancel open requests
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
            {deliveries.length} Total Requests
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
                <th className="px-6 py-3.5">Shelter &amp; Hub</th>
                <th className="px-4 py-3.5">Bundle</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5">Volunteer</th>
                <th className="px-6 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {deliveries.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-6 py-10 text-center text-sm text-slate-500"
                  >
                    No delivery requests yet. Post one using the form above.
                  </td>
                </tr>
              ) : (
                deliveries.map((del) => {
                  const isEditing = editingId === del.id;
                  const isBusy = busyDeliveryId === del.id;

                  return (
                    <tr key={del.id} className="hover:bg-slate-50/70">
                      <td className="px-6 py-4">
                        <p className="font-bold text-slate-950">{del.shelterName}</p>
                        {isEditing ? (
                          <select
                            value={editingHubId}
                            onChange={(e) => setEditingHubId(e.target.value)}
                            aria-label="Edit collection point hub"
                            className="mt-1 rounded-lg border border-sky-400 bg-white px-2 py-1 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                          >
                            {collectionPoints.map((cp) => (
                              <option key={cp.id} value={cp.id}>
                                {cp.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <p className="text-xs font-medium text-slate-500">
                            From {del.collectionPointName}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-4">
                        {isEditing ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={1}
                              max={500}
                              value={editingQty}
                              onChange={(e) => setEditingQty(e.target.value)}
                              aria-label="Edit quantity"
                              className="w-20 rounded-lg border border-sky-400 px-2 py-1 text-xs font-bold text-slate-950 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                            />
                            <span className="text-xs font-medium text-slate-600">
                              {del.itemType}
                            </span>
                            <button
                              type="button"
                              onClick={() => saveEdit(del)}
                              disabled={isBusy}
                              className="rounded-lg bg-emerald-600 p-1 text-white hover:bg-emerald-700"
                              title="Save changes"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="rounded-lg bg-slate-200 p-1 text-slate-700 hover:bg-slate-300"
                              title="Cancel edit"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-900">
                            {del.quantity} {del.itemType}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-4">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                            STATUS_BADGES[del.status]
                          }`}
                        >
                          {del.status}
                        </span>
                      </td>

                      <td className="px-4 py-4 text-xs font-semibold text-slate-700">
                        {del.volunteerName ? (
                          del.volunteerName
                        ) : (
                          <span className="font-normal italic text-slate-400">
                            Unassigned
                          </span>
                        )}
                      </td>

                      <td className="px-6 py-4 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          {del.status !== "DELIVERED" && !isEditing && (
                            <button
                              type="button"
                              onClick={() => startEdit(del)}
                              disabled={isBusy || !isCoordinator}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                              title={
                                !isCoordinator
                                  ? "Switch to Coordinator role to edit"
                                  : "Edit quantity or hub mid-route"
                              }
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Edit Qty
                            </button>
                          )}

                          {del.status === "CLAIMED" && (
                            <button
                              type="button"
                              onClick={() => onMarkDelivered(del)}
                              disabled={isBusy}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Delivered
                            </button>
                          )}

                          {del.status === "OPEN" &&
                            (confirmCancelId === del.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmCancelId(null);
                                    onCancelDelivery(del.id);
                                  }}
                                  disabled={isBusy || !isCoordinator}
                                  className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                                >
                                  Confirm Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmCancelId(null)}
                                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                                >
                                  Keep
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmCancelId(del.id)}
                                disabled={isBusy || !isCoordinator}
                                title={
                                  !isCoordinator
                                    ? "Switch to Coordinator role to cancel"
                                    : "Cancel open request"
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Cancel
                              </button>
                            ))}

                          {del.status === "DELIVERED" && (
                            <span className="text-xs font-medium text-emerald-700">
                              Completed
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
