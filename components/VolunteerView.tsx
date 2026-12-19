"use client";

import {
  CheckCircle2,
  Clock,
  HandHeart,
  MapPin,
  Package,
  Truck,
  Undo2,
  UserCheck,
} from "lucide-react";
import type { CollectionPoint, Delivery } from "@/lib/types";
import { CollectionPointsGrid } from "./CollectionPointsGrid";
import { StatsBar } from "./StatsBar";

interface VolunteerViewProps {
  collectionPoints: CollectionPoint[];
  deliveries: Delivery[];
  busyDeliveryId: string | null;
  onSelectClaim: (delivery: Delivery) => void;
  onMarkDelivered: (deliveryId: string) => Promise<void>;
  onCancelClaim?: (deliveryId: string) => Promise<void>;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function VolunteerView({
  collectionPoints,
  deliveries,
  busyDeliveryId,
  onSelectClaim,
  onMarkDelivered,
  onCancelClaim,
}: VolunteerViewProps) {
  const openDeliveries = deliveries.filter((d) => d.status === "OPEN");
  const claimedDeliveries = deliveries.filter((d) => d.status === "CLAIMED");
  const completedDeliveries = deliveries.filter((d) => d.status === "DELIVERED");

  return (
    <div className="space-y-8">
      <StatsBar collectionPoints={collectionPoints} deliveries={deliveries} />

      <CollectionPointsGrid collectionPoints={collectionPoints} />

      {/* Open Shelter Requests */}
      <section aria-label="Open Shelter Requests">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-950">
              Open Shelter Requests
            </h2>
            <p className="text-sm text-slate-600">
              Claim an available bundle below — atomic lock ensures no two volunteers double-claim
            </p>
          </div>
          <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
            {openDeliveries.length} Open
          </span>
        </div>

        {openDeliveries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
            <p className="mt-2 text-sm font-bold text-slate-900">
              All shelter requests have been claimed!
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Switch to the Shelter / Coordinator tab to post a new urgent request.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {openDeliveries.map((del) => (
              <article
                key={del.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-all hover:border-sky-300 hover:shadow-md"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                      URGENT · OPEN
                    </span>
                    <span className="flex items-center gap-1 text-xs text-slate-400">
                      <Clock className="h-3 w-3" />
                      {formatTime(del.createdAt)}
                    </span>
                  </div>

                  <h3 className="mt-3 text-base font-bold text-slate-950">
                    {del.shelterName}
                  </h3>

                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-600">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                    Pickup from <strong className="text-slate-900">{del.collectionPointName}</strong>
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <div className="flex items-center gap-2">
                    <div className="rounded-lg bg-sky-50 p-2 text-sky-700">
                      <Package className="h-4 w-4" />
                    </div>
                    <div>
                      <span className="block text-sm font-extrabold text-slate-950">
                        {del.quantity} {del.itemType}
                      </span>
                      <span className="block text-[11px] font-medium text-slate-500">
                        Ready for pickup
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectClaim(del)}
                    disabled={busyDeliveryId === del.id}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-sky-700 disabled:opacity-50"
                  >
                    <HandHeart className="h-4 w-4" />
                    Claim Pickup
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Active Pickups (Claimed) */}
      <section aria-label="Active Pickups">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-950">
              Active Pickups (En Route)
            </h2>
            <p className="text-sm text-slate-600">
              Mark claimed bundles as delivered or release a claim to refund hub stock
            </p>
          </div>
          <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-bold text-sky-800">
            {claimedDeliveries.length} Claimed
          </span>
        </div>

        {claimedDeliveries.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
            No active pickups in transit right now.
          </div>
        ) : (
          <div className="space-y-3">
            {claimedDeliveries.map((del) => (
              <div
                key={del.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-sky-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-bold text-sky-800">
                      <Truck className="h-3 w-3" />
                      CLAIMED
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
                      <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                      {del.volunteerName}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-950">
                    {del.shelterName}
                  </h3>
                  <p className="text-xs font-medium text-slate-600">
                    <strong className="text-slate-900">
                      {del.quantity} {del.itemType}
                    </strong>{" "}
                    · Picked up from {del.collectionPointName}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {onCancelClaim && (
                    <button
                      type="button"
                      onClick={() => onCancelClaim(del.id)}
                      disabled={busyDeliveryId === del.id}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      title="Release claim and refund hub stock"
                    >
                      <Undo2 className="h-3.5 w-3.5" />
                      Release Claim
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onMarkDelivered(del.id)}
                    disabled={busyDeliveryId === del.id}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {busyDeliveryId === del.id ? "Updating..." : "Mark Delivered"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Recently Delivered */}
      {completedDeliveries.length > 0 && (
        <section aria-label="Completed Deliveries">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
              Completed Deliveries ({completedDeliveries.length})
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {completedDeliveries.map((del) => (
              <div
                key={del.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 px-4 py-3"
              >
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {del.shelterName}
                  </p>
                  <p className="text-xs text-slate-600">
                    {del.quantity} {del.itemType} delivered by{" "}
                    <strong className="text-slate-800">{del.volunteerName}</strong>
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                  <CheckCircle2 className="h-3 w-3" />
                  DELIVERED
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
