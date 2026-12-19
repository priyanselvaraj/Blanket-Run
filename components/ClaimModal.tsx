"use client";

import { useEffect, useState } from "react";
import { Lock, Package, ShieldCheck, X } from "lucide-react";
import type { Delivery } from "@/lib/types";

interface ClaimModalProps {
  delivery: Delivery | null;
  defaultVolunteerName?: string;
  submitting: boolean;
  onClose: () => void;
  onConfirm: (deliveryId: string, volunteerName: string) => Promise<void>;
}

const VOLUNTEER_NAME_KEY = "blanket_run_volunteer_name";

export function ClaimModal({
  delivery,
  defaultVolunteerName,
  submitting,
  onClose,
  onConfirm,
}: ClaimModalProps) {
  const [volunteerName, setVolunteerName] = useState("");
  const [localError, setLocalError] = useState("");

  useEffect(() => {
    if (delivery) {
      setLocalError("");
      try {
        const saved = window.sessionStorage.getItem(VOLUNTEER_NAME_KEY);
        setVolunteerName(saved || defaultVolunteerName || "");
      } catch {
        setVolunteerName(defaultVolunteerName || "");
      }
    }
  }, [delivery, defaultVolunteerName]);

  if (!delivery) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = volunteerName.trim();
    if (!trimmed) {
      setLocalError("Please enter your name so the shelter knows who is picking up.");
      return;
    }
    try {
      window.sessionStorage.setItem(VOLUNTEER_NAME_KEY, trimmed);
    } catch {
      // Ignore storage errors
    }
    await onConfirm(delivery.id, trimmed);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="claim-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl bg-sky-100 p-2 text-sky-700">
              <Package className="h-5 w-5" />
            </div>
            <div>
              <h3 id="claim-modal-title" className="text-lg font-bold text-slate-950">
                Claim Shelter Pickup
              </h3>
              <p className="text-xs font-medium text-slate-500">
                Atomic reservation · Prevents double-booking
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-600">Destination Shelter</span>
            <span className="font-bold text-slate-950">{delivery.shelterName}</span>
          </div>
          <div className="mt-2 flex items-center justify-between">
            <span className="font-semibold text-slate-600">Pickup Hub</span>
            <span className="font-medium text-slate-900">
              {delivery.collectionPointName}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between">
            <span className="font-semibold text-slate-600">Bundle</span>
            <span className="inline-flex items-center rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-bold text-sky-800">
              {delivery.quantity} {delivery.itemType}
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="volunteer-name-input"
              className="block text-sm font-semibold text-slate-900"
            >
              Volunteer Name
            </label>
            <input
              id="volunteer-name-input"
              type="text"
              autoFocus
              value={volunteerName}
              onChange={(e) => {
                setVolunteerName(e.target.value);
                if (localError) setLocalError("");
              }}
              placeholder="e.g. Rohan Verma"
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
            />
            {localError && (
              <p className="mt-1.5 text-xs font-semibold text-red-600">{localError}</p>
            )}
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-xs text-sky-900">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
            <span>
              Protected by conditional write check (
              <code className="font-mono font-semibold">status = OPEN</code> &amp;{" "}
              <code className="font-mono font-semibold">
                stock &gt;= {delivery.quantity}
              </code>
              ). If another tab claims first, you will see a conflict alert.
            </span>
          </div>

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-slate-800 disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4 text-sky-400" />
              {submitting ? "Reserving..." : "Confirm Pickup"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
